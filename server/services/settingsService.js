const BusinessSettings = require('../models/BusinessSettings');
const { httpError } = require('./httpError');

const DEFAULTS = {
  deliveryFee: 5, freeDeliveryAbove: 50, taxRatePercent: 0, pickupEnabled: true,
  businessDayStartHour: 0, timezone: 'Asia/Karachi',
};
const LIMITS = {
  deliveryFee: [0, 100000], freeDeliveryAbove: [0, 10000000], taxRatePercent: [0, 100], businessDayStartHour: [0, 12],
};

const getSettings = async () => {
  const saved = await BusinessSettings.findById('business').lean();
  const settings = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) if (saved?.[key] !== undefined) settings[key] = saved[key];
  return settings;
};

const readChanges = (body) => {
  const changes = {};
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (body[key] === undefined) continue;
    const value = typeof body[key] === 'string' && !body[key].trim() ? NaN : Number(body[key]);
    if (!Number.isFinite(value) || value < min || value > max) {
      throw httpError(400, `${key} must be a number from ${min} to ${max}`);
    }
    if (key === 'businessDayStartHour' && !Number.isInteger(value)) {
      throw httpError(400, 'businessDayStartHour must be a whole hour');
    }
    changes[key] = value;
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

const updateSettings = async (body) => {
  const changes = readChanges(body || {});
  await BusinessSettings.updateOne({ _id: 'business' }, { $set: changes }, { upsert: true, runValidators: true });
  return changes;
};

module.exports = { getSettings, updateSettings, DEFAULTS };
