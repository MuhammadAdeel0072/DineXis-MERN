const asyncHandler = require('express-async-handler');
const connections = require('../services/integrations/connections');
const jobs = require('../services/integrations/jobs');
const { receive } = require('../services/integrations/webhooks');
const { workerState, tick } = require('../services/integrations/worker');
const { catalogue } = require('../services/integrations/providers');
const { hasKey } = require('../services/integrations/secretBox');
const online = require('../services/onlinePaymentService');
const accounting = require('../services/accountingService');
const Job = require('../models/IntegrationJob');
const WebhookEvent = require('../models/WebhookEvent');
const FiscalInvoice = require('../models/FiscalInvoice');
const OnlinePayment = require('../models/OnlinePayment');
const { can } = require('../services/permissions');
const { currentBranch } = require('../services/branchScope');
const { httpError } = require('../services/httpError');
const { cleanText } = require('../services/orderService');

const paged = async (Model, filter, query, shape = (x) => x, prepare = (q) => q) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  const [rows, total] = [await prepare(Model.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit)).lean(), await Model.countDocuments(filter)];
  return { rows: rows.map(shape), page, pages: Math.max(1, Math.ceil(total / limit)), total };
};
const oneOf = (value, list) => (list.includes(value) ? value : undefined);

// Someone for one branch sees that branch and what belongs to all.
const visible = () => (currentBranch() === undefined ? {} : { $or: [{ branch: currentBranch() }, { branch: null }] });

const describe = ({ key, kind, name, about, docs, environments, perBranch, untestable, signIn, sandboxNote, secrets, settings }) => (
  { key, kind, name, about, docs, environments, perBranch: Boolean(perBranch), untestable: Boolean(untestable), signIn: Boolean(signIn), sandboxNote, secrets, settings });

// @desc    Providers, connections, and how everything is going
// @route   GET /api/integrations
const overview = asyncHandler(async (req, res) => {
  const full = can(req.user, 'owner');
  const found = await connections.listConnections(visible());
  const since = new Date(Date.now() - 24 * 3600000);
  const counts = [];
  for (const connection of found) {
    const mine = { connection: connection._id };
    counts.push({
      waiting: await Job.countDocuments({ ...mine, status: { $in: ['waiting', 'sending'] } }), failed: await Job.countDocuments({ ...mine, status: 'failed' }),
      unknown: await Job.countDocuments({ ...mine, status: 'unknown' }), done: await Job.countDocuments({ ...mine, status: 'done', finishedAt: { $gt: since } }),
    });
  }
  res.json({
    mayManage: full,
    worker: await workerState(),
    ...(full && { server: { key: hasKey(), publicUrl: online.siteUrl() || null }, providers: Object.values(catalogue).map(describe) }),
    connections: found.map((c, i) => ({ ...connections.view(c, { full }), jobs: counts[i], ...(full && catalogue[c.provider].webhook && online.siteUrl() && { webhookUrl: `${online.siteUrl()}/api/webhooks/${c.provider}` }) })),
    attention: {
      jobs: await Job.countDocuments({ status: { $in: ['failed', 'unknown'] } }),
      fiscal: await FiscalInvoice.countDocuments({ state: { $in: ['held', 'failed', 'unknown'] } }),
      payments: await OnlinePayment.countDocuments({ problem: { $exists: true }, state: { $in: ['paid', 'wrong', 'extra'] } }),
    },
  });
});

const shown = (connection) => connections.view(connection, { full: true });

// @route   PUT /api/integrations/connections {provider, environment, branchId, settings, secrets}
const save = asyncHandler(async (req, res) => {
  const { provider, environment, branchId, settings, secrets } = req.body;
  if (typeof provider !== 'string' || !Object.hasOwn(catalogue, provider)) throw httpError(404, 'Unknown provider');
  res.json(shown(await connections.saveConnection({ provider, environment, branchId, settings, secrets }, req.user)));
});
// @route   POST /api/integrations/connections/:id/test
const test = asyncHandler(async (req, res) => { res.json(shown(await connections.testConnection(req.params.id, req.user))); });
// @route   PUT /api/integrations/connections/:id/enabled {enabled}
const enable = asyncHandler(async (req, res) => { res.json(shown(await connections.setEnabled(req.params.id, req.body.enabled, req.user))); });
// @route   DELETE /api/integrations/connections/:id/credentials
const forget = asyncHandler(async (req, res) => { res.json(shown(await connections.removeCredentials(req.params.id, req.user))); });

const jobRow = (job) => {
  const { _id, type, title, provider, environment, status, attempts, nextAt, error, result, history, createdAt, finishedAt, branch } = job;
  return { _id, type, title, provider, environment, status, attempts, nextAt, error, result, history, createdAt, finishedAt, branch, may: jobs.choicesOf(job) };
};
// @route   GET /api/integrations/jobs?status&connection&page
const listJobs = asyncHandler(async (req, res) => {
  const status = req.query.status === 'attention' ? { $in: ['failed', 'unknown'] } : oneOf(req.query.status, ['waiting', 'done', 'failed', 'unknown', 'dropped']);
  const connection = /^[0-9a-f]{24}$/.test(req.query.connection) ? req.query.connection : undefined;
  res.json(await paged(Job, { ...(status && { status }), ...(connection && { connection }) }, req.query, jobRow));
});
// @route   POST /api/integrations/jobs/:id/retry | /drop {reason} | /decide {arrived, number}
const retry = asyncHandler(async (req, res) => { res.json(jobRow(await jobs.retry(req.params.id, req.user))); });
const drop = asyncHandler(async (req, res) => { res.json(jobRow(await jobs.drop(req.params.id, req.body.reason, req.user))); });
const decide = asyncHandler(async (req, res) => { res.json(jobRow(await jobs.decide(req.params.id, req.body, req.user))); });

// @route   GET /api/integrations/webhooks
const listWebhooks = asyncHandler(async (req, res) => {
  res.json(await paged(WebhookEvent, {}, req.query, ({ _id, provider, environment, type, status, note, deliveries, createdAt, handledAt }) => ({ _id, provider, environment, type, status, note, deliveries, createdAt, handledAt })));
});

// @route   GET /api/integrations/fiscal?state
const listFiscal = asyncHandler(async (req, res) => {
  const { state } = req.query;
  const filter = state === 'attention' ? { state: { $in: ['held', 'failed', 'unknown'] } } : state === 'open' ? { state: { $nin: ['sent', 'dropped'] } } : oneOf(state, ['sent', 'waiting']) ? { state } : {};
  const page = await paged(FiscalInvoice, filter, req.query, ({ payload, ...invoice }) => ({ ...invoice, total: payload?.TotalBillAmount ?? null, tax: payload?.TotalTaxCharged ?? null }), (q) => q.populate('order', 'orderNumber totalPrice'));
  const keys = page.rows.map((r) => `fiscal.send:${r._id}`);
  const list = new Map((await Job.find({ key: { $in: keys } }).lean()).map((j) => [j.key, j]));
  res.json({ ...page, rows: page.rows.map((r) => { const job = list.get(`fiscal.send:${r._id}`); return { ...r, job: job && jobRow(job) }; }) });
});

// @route   GET /api/integrations/payments?show=problems
const listOnline = asyncHandler(async (req, res) => {
  const filter = req.query.show === 'problems' ? { problem: { $exists: true }, state: { $in: ['paid', 'wrong', 'extra'] } } : {};
  res.json(await paged(OnlinePayment, filter, req.query, ({ by, connection, ...p }) => p, (q) => q.populate('order', 'orderNumber')));
});
const checkOnline = asyncHandler(async (req, res) => {
  const { state, problem, providerState } = await online.checkAgain(req.params.id);
  res.json({ state, problem, providerState });
});
const returnOnline = asyncHandler(async (req, res) => {
  const reason = cleanText(req.body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  await online.returnExtra(req.params.id, reason, req.user);
  res.json({ message: 'The refund is on its way' });
});
// @route   POST /api/integrations/connections/:id/test-payment
const testPayment = asyncHandler(async (req, res) => { res.status(201).json(await online.startTest(req.params.id, req.user)); });

// --- Accounting ---
const signIn = asyncHandler(async (req, res) => { res.json({ url: await accounting.beginSignIn(req.params.id, req.user) }); });
// @desc    The owner's browser comes back from the provider. No login is sent
//          here; the one-time `state` shows who started it.
// @route   GET /api/integrations/return
const signInReturn = asyncHandler(async (req, res) => {
  let result = 'ok';
  try { await accounting.endSignIn(req.query); } catch (error) {
    if (!error.status) throw error;
    result = error.message;
  }
  res.redirect(303, `${online.adminUrl()}/integrations?${new URLSearchParams({ tab: 'connections', signin: result })}`);
});
const readAccounts = asyncHandler(async (req, res) => { res.json(await accounting.readAccounts(req.params.id)); });
const saveAccounts = asyncHandler(async (req, res) => { res.json(shown(await accounting.saveAccounts(req.params.id, req.body.accounts, req.user))); });
const listEntries = asyncHandler(async (req, res) => { res.json({ rows: await accounting.listEntries() }); });
const sendMissing = asyncHandler(async (req, res) => { res.json({ planned: await accounting.planMissing(req.user) }); });
const compareEntry = asyncHandler(async (req, res) => { res.json(await accounting.compareEntry(req.params.id)); });

// --- Outside callers ---

// @desc    A message from a provider. The signature decides, not who calls.
// @route   POST /api/webhooks/:provider
const webhook = asyncHandler(async (req, res) => {
  const status = Object.hasOwn(catalogue, req.params.provider) ? await receive(req.params.provider, req.rawBody, req.headers) : 404;
  res.status(status).json({ received: status === 200 });
});

/** For a scheduler, where no worker can run. */
const cron = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });
  return res.json({ ok: true, ...await tick('scheduler', Date.now() + 40000) });
};

module.exports = {
  overview, save, test, enable, forget, listJobs, retry, drop, decide, listWebhooks, listFiscal, listOnline, checkOnline, returnOnline, testPayment, signIn, signInReturn, readAccounts, saveAccounts, listEntries, sendMissing, compareEntry, webhook, cron,
};
