const BusinessSettings = require('../models/BusinessSettings');
const { httpError } = require('./httpError');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { businessDate } = require('./businessDay');
const { ratesOn, hasRates } = require('./taxService');
const { WAYS } = require('./billRules');

const DEFAULTS = {
  deliveryFee: 5, freeDeliveryAbove: 50, taxRatePercent: 0, pickupEnabled: true,
  businessDayStartHour: 0, timezone: 'Asia/Karachi', reservationMinutes: 120, reservationAdvance: 1000,
  businessName: '', businessAddress: '', businessPhone: '', taxName: '', taxNumber: '', receiptNote: '',
};
// Words for the receipt, and how long each may be.
const TEXTS = { businessName: 80, businessAddress: 200, businessPhone: 40, taxName: 40, taxNumber: 40, receiptNote: 200 };
const LIMITS = {
  deliveryFee: [0, 100000], freeDeliveryAbove: [0, 10000000], taxRatePercent: [0, 100], businessDayStartHour: [0, 12],
  reservationMinutes: [15, 720], reservationAdvance: [0, 1000000],
};
const WHOLE = { businessDayStartHour: 'hour', reservationMinutes: 'number of minutes' };

const getSettings = async () => {
  const saved = await BusinessSettings.findById('business').lean();
  const settings = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) if (saved?.[key] !== undefined) settings[key] = saved[key];
  // The tax table decides from its first day on; before that, the one rate.
  settings.taxRates = await ratesOn(businessDate(new Date(), settings)) || Object.fromEntries(WAYS.map((way) => [way, settings.taxRatePercent]));
  settings.taxRatePercent = settings.taxRates.cash;
  return settings;
};

/** The figures no owner has decided yet: they are placeholders, not advice. */
const unconfirmedSettings = async () => {
  const saved = await BusinessSettings.findById('business').select('confirmed').lean();
  return Object.keys(LIMITS).filter((key) => !saved?.confirmed?.includes(key));
};

const readChanges = (body) => {
  const changes = {};
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (body[key] === undefined) continue;
    const value = typeof body[key] === 'string' && !body[key].trim() ? NaN : Number(body[key]);
    if (!Number.isFinite(value) || value < min || value > max) {
      throw httpError(400, `${key} must be a number from ${min} to ${max}`);
    }
    if (WHOLE[key] && !Number.isInteger(value)) throw httpError(400, `${key} must be a whole ${WHOLE[key]}`);
    changes[key] = value;
  }
  for (const [key, max] of Object.entries(TEXTS)) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string' || body[key].trim().length > max) throw httpError(400, `${key} must be at most ${max} letters`);
    changes[key] = body[key].trim();
  }
  if (body.pickupEnabled !== undefined) {
    if (typeof body.pickupEnabled !== 'boolean') throw httpError(400, 'pickupEnabled must be true or false');
    changes.pickupEnabled = body.pickupEnabled;
  }
  if (body.timezone !== undefined) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: body.timezone });
    } catch {
      throw httpError(400, 'timezone must be a name such as Asia/Karachi');
    }
    changes.timezone = body.timezone;
  }
  if (!Object.keys(changes).length) throw httpError(400, 'No settings to change');
  return changes;
};

const updateSettings = async (body, actor) => {
  const changes = readChanges(body || {});
  await runInTransaction(async () => {
    const before = await getSettings();
    if (changes.taxRatePercent !== undefined && changes.taxRatePercent !== before.taxRatePercent && await hasRates()) {
      throw httpError(409, 'The tax is set in the tax table. Add the new rates there.');
    }
    const changed = Object.keys(changes).filter((key) => changes[key] !== before[key]);
    await BusinessSettings.updateOne({ _id: 'business' }, {
      $set: changes,
      $addToSet: { confirmed: { $each: Object.keys(changes).filter((key) => key in LIMITS) } },
    }, { upsert: true, runValidators: true, setDefaultsOnInsert: false });
    if (!changed.length) return;
    await recordAudit(actor, 'settings.changed', `Changed ${changed.map((key) => `${key} from ${before[key]} to ${changes[key]}`).join(', ')}`, { entity: 'settings', entityId: 'business' });
  });
  return changes;
};

module.exports = { getSettings, unconfirmedSettings, updateSettings, DEFAULTS };
