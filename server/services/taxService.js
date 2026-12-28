// The owner's tax rates. The app never supplies a rate of its own.
const mongoose = require('mongoose');
const TaxRate = require('../models/TaxRate');
const BusinessSettings = require('../models/BusinessSettings');
const IntegrationConnection = require('../models/IntegrationConnection');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { businessDate, dayStart } = require('./businessDay');
const { httpError } = require('./httpError');
const { WAYS } = require('./billRules');

/** The rates that count on a day, or null when none were entered. */
const ratesOn = async (day) => {
  const entry = await TaxRate.findOne({ from: { $lte: day } }).sort({ from: -1, _id: -1 }).lean();
  if (!entry) return null;
  const { Online } = entry.rates; // missing: the same as cash
  return { ...Object.fromEntries(WAYS.map((way) => [way, entry.rates[way]])), ...(Online !== undefined && { Online }) };
};

const readRates = (rates) => Object.fromEntries([...WAYS, ...(rates?.Online !== undefined ? ['Online'] : [])].map((way) => {
  const value = rates?.[way];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) throw httpError(400, 'Enter a rate from 0 to 100 for every way to pay');
  return [way, value];
}));

const addRate = ({ from, rates, note }, { actor, settings }) => runInTransaction(async () => {
  const today = businessDate(new Date(), settings);
  if (typeof from !== 'string') throw httpError(400, 'Choose the day these rates start');
  dayStart(from, settings); // refuses a wrong date
  if (from < today) throw httpError(400, 'Rates cannot start in the past: those bills are already made');
  const clean = readRates(rates);
  if (clean.Online === undefined && await IntegrationConnection.exists({ kind: 'payment', enabled: true })) throw httpError(400, 'Enter the rate for online payments too');
  const [saved] = await TaxRate.create([{ from, rates: clean, note: note || undefined, by: actor._id }]);
  await BusinessSettings.updateOne({ _id: 'business' }, { $addToSet: { confirmed: 'taxRatePercent' } }, { upsert: true, setDefaultsOnInsert: false });
  await recordAudit(actor, 'settings.tax', `Set the tax from ${from}: ${Object.keys(clean).map((way) => `${way} ${clean[way]}%`).join(', ')}${note ? `. ${note}` : ''}`, { entity: 'settings', entityId: saved._id });
  return saved.toObject();
});

const removeRate = (id, { actor, settings }) => runInTransaction(async () => {
  const entry = mongoose.isValidObjectId(id) && await TaxRate.findById(id);
  if (!entry) throw httpError(404, 'Tax rate not found');
  if (entry.from <= businessDate(new Date(), settings)) throw httpError(409, 'These rates have started. Add new ones instead.');
  await entry.deleteOne();
  await recordAudit(actor, 'settings.tax', `Removed the tax planned from ${entry.from}`, { entity: 'settings', entityId: entry._id });
});

const listRates = () => TaxRate.find({}).sort({ from: -1, _id: -1 }).populate('by', 'firstName lastName').lean();
const hasRates = async () => Boolean(await TaxRate.exists({}));

module.exports = { ratesOn, addRate, removeRate, listRates, hasRates };
