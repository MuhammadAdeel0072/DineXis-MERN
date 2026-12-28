// The list of things to do at outside services. `plan` runs inside the
// transaction of the change that needs it; the worker carries it out later.
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Job = require('../../models/IntegrationJob');
const Connection = require('../../models/IntegrationConnection');
const { runInTransaction } = require('../transaction');
const { recordAudit } = require('../auditService');
const { httpError } = require('../httpError');
const { ProviderError, clean } = require('./providerCall');

const MINUTE = 60 * 1000;
const WAITS = [0.5, 2, 10, 30, 120, 360, 720, 1440].map((m) => m * MINUTE);
const LEASE = 3 * MINUTE; // longer than any request to a provider may take
const KEEP = 20; // tries shown to people

// type -> { run(job, { unsure, last }), failed(job, message) }. Set by the services that own the work.
const handlers = {};
const handle = (type, handler) => { handlers[type] = handler; };

/** Plan work once. Planning the same `key` again changes nothing. */
const plan = (type, { key, title, connection, entityId, branch, delay = 0 }) => Job.updateOne({ key: `${type}:${key}`, branch: branch || undefined }, {
  $setOnInsert: {
    type, title, connection: connection?._id, provider: connection?.provider, environment: connection?.environment,
    entityId: entityId && String(entityId), status: 'waiting', attempts: 0, nextAt: new Date(Date.now() + delay),
  },
}, { upsert: true, setDefaultsOnInsert: true });

const claim = async (now) => {
  const lease = crypto.randomUUID();
  // The record as it was: whether an earlier try may have reached the provider.
  const before = await Job.findOneAndUpdate({
    $or: [{ status: { $in: ['waiting', 'unknown'] }, nextAt: { $lte: now } }, { status: 'sending', leaseUntil: { $lt: now } }],
  }, { $set: { status: 'sending', lease, leaseUntil: new Date(now.getTime() + LEASE) }, $inc: { attempts: 1 } }, { sort: { nextAt: 1 }, returnDocument: 'before' });
  return before && { job: before, lease, unsure: before.status !== 'waiting' };
};

const finish = async ({ job, lease }, started, { outcome, set, unset = {}, message }) => Job.updateOne({ _id: job._id, lease, status: 'sending' }, {
  $set: set,
  $unset: { lease: 1, leaseUntil: 1, ...unset },
  $push: { history: { $each: [{ at: new Date(), outcome, message, ms: Date.now() - started }], $slice: -KEEP } },
});

const carryOut = async (claimed) => {
  const { job, unsure } = claimed;
  const started = Date.now();
  const attempts = job.attempts + 1;
  const last = attempts >= WAITS.length;
  const later = (ms) => new Date(Date.now() + ms);
  const handler = handlers[job.type];
  try {
    if (!handler) throw new ProviderError('final', 'Nothing here can carry this out');
    if (job.connection && !handler.evenWhenOff && !(await Connection.exists({ _id: job.connection, enabled: true }))) {
      // Not a failed try: it goes on when the connection is back.
      await finish(claimed, started, { outcome: 'waiting', message: 'The connection is switched off', set: { status: unsure ? 'unknown' : 'waiting', nextAt: later(10 * MINUTE), attempts: job.attempts, error: 'The connection is switched off' } });
      return 'waiting';
    }
    const { result, again, dropped } = (await handler.run(job, { unsure, last })) || {};
    if (again) {
      await finish(claimed, started, { outcome: 'waiting', message: result, set: { status: 'waiting', nextAt: later(again), attempts: 0, result }, unset: { error: 1 } });
      return 'waiting';
    }
    await finish(claimed, started, { outcome: dropped ? 'dropped' : 'done', message: result, set: { status: dropped ? 'dropped' : 'done', result, finishedAt: new Date() }, unset: { nextAt: 1, error: 1 } });
    return 'done';
  } catch (error) {
    const kind = error instanceof ProviderError ? error.kind : error.status && error.status < 500 ? 'final' : 'temporary';
    const message = clean(error.message);
    if (!(error instanceof ProviderError) && !error.status) console.error(`Integration job ${job.type} failed:`, error);
    if (kind === 'unknown' || (kind === 'temporary' && unsure)) {
      // Whether it is safe to look and try again is for the service to say.
      const nextAt = handler?.canCheck && !last && !error.hold ? later(Math.max(WAITS[Math.min(attempts, WAITS.length - 1)], 2 * MINUTE)) : undefined;
      await finish(claimed, started, { outcome: 'unknown', message, set: { status: 'unknown', error: message, ...(nextAt && { nextAt }) }, unset: nextAt ? {} : { nextAt: 1 } });
      await handler?.unsure?.(job, message);
      return 'unknown';
    }
    if (kind === 'final' || last) {
      await finish(claimed, started, { outcome: 'failed', message, set: { status: 'failed', error: message }, unset: { nextAt: 1 } });
      await handler?.failed?.(job, message);
      return 'failed';
    }
    await finish(claimed, started, { outcome: 'retry', message, set: { status: 'waiting', error: message, nextAt: later(Math.max(WAITS[attempts - 1], (error.retryAfter || 0) * 1000)) } });
    return 'waiting';
  }
};

/** Carry out what is due, one by one, until nothing is or the time is up. */
const runDue = async ({ until = Date.now() + 45000, max = 200 } = {}) => {
  const counts = {};
  for (let done = 0; done < max && Date.now() < until; done += 1) {
    const claimed = await claim(new Date());
    if (!claimed) break;
    const outcome = await carryOut(claimed);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }
  return counts;
};

const find = async (id) => {
  const job = mongoose.isValidObjectId(id) && await Job.findOne({ _id: id });
  if (!job) throw httpError(404, 'This entry was not found');
  return job;
};
const by = (actor) => `${actor.firstName || ''} ${actor.lastName || ''}`.trim() || actor.email;

/** A person asks to try again now. What may already have arrived is not resent blindly. */
const retry = (id, actor) => runInTransaction(async () => {
  const job = await find(id);
  if (!['failed', 'waiting', 'unknown'].includes(job.status)) throw httpError(409, 'There is nothing to try again');
  if (job.status === 'failed' && handlers[job.type]?.noRetry) throw httpError(409, handlers[job.type].noRetry);
  if (job.status === 'unknown' && !handlers[job.type]?.canCheck) throw httpError(409, 'It may have arrived. Check at the provider first, then say what you found.');
  job.status = job.status === 'unknown' ? 'unknown' : 'waiting';
  Object.assign(job, { nextAt: new Date(), attempts: 0 });
  job.history.push({ at: new Date(), outcome: 'asked', message: 'Asked to try again', by: by(actor) });
  await job.save();
  await handlers[job.type]?.retried?.(job);
  await recordAudit(actor, 'integration.retried', `Asked to try again: ${job.title}`, { entity: 'integration-job', entityId: job._id });
  return job;
});

/** Give up on it. What it was about is marked by its own service. */
const drop = (id, reason, actor) => runInTransaction(async () => {
  const job = await find(id);
  if (job.status !== 'failed') throw httpError(409, 'Only something that failed can be set aside');
  if (typeof reason !== 'string' || reason.trim().length < 3) throw httpError(400, 'Please give a reason');
  Object.assign(job, { status: 'dropped', finishedAt: new Date(), nextAt: undefined });
  job.history.push({ at: new Date(), outcome: 'dropped', message: reason.trim().slice(0, 300), by: by(actor) });
  await job.save();
  await handlers[job.type]?.dropped?.(job);
  await recordAudit(actor, 'integration.set_aside', `Set aside: ${job.title}. ${reason.trim().slice(0, 300)}`, { entity: 'integration-job', entityId: job._id });
  return job;
});

/**
 * It was sent, but no answer came, and a person looked at the provider: did it
 * arrive? `number` is what the provider calls it, where that matters.
 */
const decide = (id, { arrived, number }, actor) => runInTransaction(async () => {
  const job = await find(id);
  if (job.status !== 'unknown' || !handlers[job.type]?.decide) throw httpError(409, 'There is nothing to decide here');
  if (typeof arrived !== 'boolean') throw httpError(400, 'Say whether it arrived');
  const next = await handlers[job.type].decide(job, { arrived, number }, actor); // done, failed or waiting
  Object.assign(job, { status: next, error: undefined, attempts: 0, nextAt: next === 'waiting' ? new Date() : undefined, finishedAt: next === 'waiting' ? undefined : new Date() });
  job.history.push({ at: new Date(), outcome: 'decided', message: arrived ? 'It arrived' : 'It did not arrive', by: by(actor) });
  await job.save();
  await recordAudit(actor, 'integration.decided', `Said that it ${arrived ? 'arrived' : 'did not arrive'}: ${job.title}`, { entity: 'integration-job', entityId: job._id });
  return job;
});

/** What a person can do about an entry now. */
const choicesOf = (job) => {
  const handler = handlers[job.type] || {};
  return {
    retry: (job.status === 'failed' && !handler.noRetry) || (job.status === 'waiting' && job.attempts > 0) || (job.status === 'unknown' && Boolean(handler.canCheck)),
    decide: job.status === 'unknown' && Boolean(handler.decide), needsNumber: Boolean(handler.needsNumber),
    drop: job.status === 'failed',
  };
};

module.exports = { handle, plan, runDue, retry, drop, decide, choicesOf, MINUTE };
