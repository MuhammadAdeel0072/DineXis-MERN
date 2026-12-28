// Looks for work and carries it out. It can run in three ways (WORKER_MODE):
//   separate  `npm run worker`, a process of its own: recommended
//   inline    inside the API process, for a small restaurant with one server
//   (none)    only through /api/cron/integrations, called by a scheduler
// Several may run at once: each piece of work is taken by one of them.
const WorkerBeat = require('../../models/WorkerBeat');
const { runDue } = require('./jobs');
const { getSettings } = require('../settingsService');
const { businessDate } = require('../businessDay');

// These register what they can do.
require('./webhooks');
require('../onlinePaymentService');
require('../fiscalService');
require('../accountingService');
const { expirePoints } = require('../LoyaltyService');

const POLL = 5000;

const housekeeping = async () => {
  const day = businessDate(new Date(), await getSettings());
  await WorkerBeat.updateOne({ _id: 'housekeeping' }, { $setOnInsert: { day: '' } }, { upsert: true });
  const mine = await WorkerBeat.updateOne({ _id: 'housekeeping', day: { $ne: day } }, { $set: { day, at: new Date() } });
  if (!mine.modifiedCount) return;
  await expirePoints();
  await require('../onlinePaymentService').planReconciliation(day);
};

const tick = async (mode, until) => {
  await WorkerBeat.updateOne({ _id: 'worker' }, { $set: { at: new Date(), mode } }, { upsert: true });
  await housekeeping();
  return runDue({ until });
};

/** Work until `stop()`, which waits for what is running. */
const start = (mode) => {
  let timer;
  let running = Promise.resolve();
  let stopped = false;
  const round = () => {
    running = tick(mode).catch((error) => console.error('Integration worker:', error.message)).finally(() => { if (!stopped) timer = setTimeout(round, POLL); });
  };
  round();
  return { stop: () => { stopped = true; clearTimeout(timer); return running; } };
};

/** Whether anything is looking for work. A daily scheduler counts for a day. */
const workerState = async () => {
  const beat = await WorkerBeat.findById('worker').lean();
  const limit = beat?.mode === 'scheduler' ? 26 * 3600000 : 2 * 60000;
  return { lastAt: beat?.at || null, mode: beat?.mode || null, running: Boolean(beat?.at && Date.now() - beat.at < limit) };
};

module.exports = { tick, housekeeping, start, workerState };
