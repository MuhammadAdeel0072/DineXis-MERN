// One entry in the accounting program for each closed day.
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const DayClose = require('../models/DayClose');
const Purchase = require('../models/Purchase');
const Expense = require('../models/Expense');
const Connection = require('../models/IntegrationConnection');
const AccountingEntry = require('../models/AccountingEntry');
const { activeFor, contextOf, load, nameOf } = require('./integrations/connections');
const { ProviderError } = require('./integrations/providerCall');
const { plan, handle } = require('./integrations/jobs');
const { ACCOUNTS, dayLines, withAccounts, compareLines } = require('./accountingRules');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const sum = (list, key) => round(list.reduce((total, item) => total + item[key], 0));

const readExtras = async ({ start, end }) => {
  const when = { $gte: start, $lt: end };
  const came = await Purchase.find({ createdAt: when }).select('total').lean();
  const undone = await Purchase.find({ cancelledAt: when }).select('total').lean();
  const paid = await Expense.find({ supplierRecord: { $exists: true }, date: when }).select('amount').lean();
  const returned = await Expense.find({ supplierRecord: { $exists: true }, voidCountsAt: when }).select('amount').lean();
  return { bought: round(sum(came, 'total') - sum(undone, 'total')), paidToSuppliers: round(sum(paid, 'amount') - sum(returned, 'amount')) };
};

/** A day was closed. Runs inside that transaction. */
const planDay = async (closing, using) => {
  const connection = using || await activeFor('accounting');
  if (!connection || closing.day < connection.settings?.from) return false;
  if (await AccountingEntry.exists({ connection: connection._id, day: closing.day })) return false;
  const [entry] = await AccountingEntry.create([{ day: closing.day, connection: connection._id, environment: connection.environment, extras: await readExtras(closing) }]);
  await AccountingEntry.updateOne({ _id: entry._id }, { $set: { text: `DineXis ${closing.day} (${String(entry._id).slice(-8)})` } });
  await plan('accounting.day', { key: String(entry._id), title: `Books for ${closing.day}`, connection, entityId: entry._id });
  return true;
};

/** Days closed before the connection was switched on. */
const planMissing = async (actor) => {
  const connection = await activeFor('accounting');
  if (!connection) throw httpError(409, 'Switch the connection on first');
  let count = 0;
  for (const { day } of await DayClose.find({ day: { $gte: connection.settings.from } }).sort({ day: 1 }).select('day').lean()) {
    if (await runInTransaction(async () => planDay(await DayClose.findOne({ day }).lean(), connection))) count += 1;
  }
  if (count) await recordAudit(actor, 'accounting.catch_up', `Sent ${count} earlier days to the books`, { entity: 'integration', entityId: connection._id });
  return count;
};

handle('accounting.day', {
  canCheck: true, // before sending, it always looks whether the entry is there
  run: async (job) => {
    const entry = await AccountingEntry.findById(job.entityId);
    if (entry.state === 'sent') return { result: 'Already sent' };
    const context = contextOf(await load(entry.connection));
    const closing = await DayClose.findOne({ day: entry.day }).lean();
    const { lines, missing } = withAccounts(dayLines(closing.figures, entry.extras), context.settings.accounts);
    if (missing) throw new ProviderError('final', `Choose an account for: ${missing.join(', ')}`);
    const { accounting } = context.provider;
    let there = null;
    if (lines.length) {
      const what = { day: entry.day, text: entry.text };
      there = await accounting.findEntry(context, what) || await accounting.postEntry(context, { ...what, lines, key: String(entry._id) });
    }
    await AccountingEntry.updateOne({ _id: entry._id }, { $set: { state: 'sent', lines, externalId: there?.id, externalStatus: there?.status, sentAt: new Date() }, $unset: { problem: 1 } });
    return { result: there ? `${lines.length} lines sent` : 'Nothing happened on this day' };
  },
  failed: (job, problem) => AccountingEntry.updateOne({ _id: job.entityId }, { $set: { state: 'failed', problem } }),
  unsure: (job, problem) => AccountingEntry.updateOne({ _id: job.entityId }, { $set: { state: 'unknown', problem } }),
  retried: (job) => AccountingEntry.updateOne({ _id: job.entityId }, { $set: { state: 'waiting' }, $unset: { problem: 1 } }),
  dropped: (job) => AccountingEntry.updateOne({ _id: job.entityId }, { $set: { state: 'dropped' } }),
});

const atProvider = async (work) => {
  try { return await work(); } catch (error) { if (error instanceof ProviderError) throw httpError(502, error.message); throw error; }
};

/** Whether the books still show what was sent. */
const compareEntry = async (id) => {
  const entry = mongoose.isValidObjectId(id) && await AccountingEntry.findById(id);
  if (!entry) throw httpError(404, 'Entry not found');
  if (entry.state !== 'sent' || !entry.externalId) throw httpError(409, 'There is nothing to compare yet');
  const context = contextOf(await load(entry.connection));
  const there = await atProvider(() => context.provider.accounting.readEntry(context, entry.externalId));
  const gone = ['DELETED', 'VOIDED'].includes(there.status);
  const differences = gone ? [] : compareLines(entry.lines, there.lines);
  entry.match = { state: gone ? 'gone' : differences.length ? 'different' : 'same', differences, at: new Date() };
  entry.externalStatus = there.status;
  await entry.save();
  return entry;
};

const listEntries = (limit = 60) => AccountingEntry.find().sort({ day: -1, _id: -1 }).limit(limit).lean();

// --- Accounts and signing in ---

const readAccounts = async (id) => {
  const context = contextOf(await load(id));
  return { accounts: ACCOUNTS, chosen: context.settings.accounts || {}, options: await atProvider(() => context.provider.accounting.listAccounts(context)) };
};
const saveAccounts = async (id, chosen, actor) => {
  if (!chosen || typeof chosen !== 'object') throw httpError(400, 'Choose the accounts');
  const { options } = await readAccounts(id);
  const clean = {};
  for (const { key, label } of ACCOUNTS) {
    if (!chosen[key]) continue;
    if (!options.some((o) => o.code === chosen[key])) throw httpError(400, `${label}: choose an account from the list`);
    clean[key] = chosen[key];
  }
  return runInTransaction(async () => {
    const connection = await load(id);
    connection.settings = { ...connection.settings, accounts: clean };
    connection.markModified('settings');
    await connection.save();
    await recordAudit(actor, 'accounting.accounts', `Chose ${Object.keys(clean).length} accounts for ${nameOf(connection)}`, { entity: 'integration', entityId: connection._id, details: clean });
    return connection;
  });
};

const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');
const returnUrl = () => `${(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/api/integrations/return`;

const beginSignIn = async (id, actor) => {
  const connection = await load(id);
  const context = contextOf(connection);
  if (!context.provider.signIn) throw httpError(400, 'This provider needs no sign-in');
  if (!context.secrets.clientId || !context.secrets.clientSecret) throw httpError(409, 'Save the client ID and client secret first');
  if (!process.env.PUBLIC_URL) throw httpError(409, 'Set PUBLIC_URL on the server first');
  const state = crypto.randomBytes(24).toString('hex');
  await Connection.updateOne({ _id: connection._id }, { $set: { signIn: { state: hash(state), until: new Date(Date.now() + 10 * 60000), by: actor._id } } });
  return context.provider.accounting.signInUrl(context, { state, returnUrl: returnUrl() });
};

/** The owner comes back from the provider. The state works once. */
const endSignIn = async ({ state, code }) => {
  const connection = typeof state === 'string' && state && await Connection.findOneAndUpdate({ 'signIn.state': hash(state), 'signIn.until': { $gt: new Date() } }, { $unset: { signIn: 1 } }, { returnDocument: 'before' });
  if (!connection) throw httpError(400, 'This sign-in has expired. Start it again.');
  if (typeof code !== 'string' || !code) throw httpError(400, 'Access was not given');
  const context = contextOf(connection);
  const { tokens, organisation } = await atProvider(() => context.provider.accounting.signedIn(context, { code, returnUrl: returnUrl() }));
  const changed = connection.settings?.organisationId && connection.settings.organisationId !== organisation.id;
  // Accounts of another organisation mean nothing there.
  if (changed && connection.enabled) throw httpError(409, 'Switch the connection off before you choose another organisation');
  await context.keepSecrets(tokens);
  await runInTransaction(async () => {
    const fresh = await load(connection._id);
    fresh.settings = { ...fresh.settings, organisationId: organisation.id, organisationName: organisation.name, ...(changed && { accounts: {} }) };
    fresh.markModified('settings');
    fresh.health = { state: 'untested' };
    await fresh.save();
    await recordAudit(null, 'integration.signed_in', `Signed in to ${nameOf(fresh)}: ${organisation.name}`, { entity: 'integration', entityId: fresh._id });
  });
};

module.exports = { planDay, planMissing, compareEntry, listEntries, readAccounts, saveAccounts, beginSignIn, endSignIn };
