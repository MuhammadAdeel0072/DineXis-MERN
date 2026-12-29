// Decides what is a problem and when to tell someone. No timers or network
// here, so every rule can be tested (tests/monitor-rules.test.js).
const MINUTE = 60 * 1000;
const age = (at, now) => (at ? now - new Date(at).getTime() : Infinity);
const spoken = (ms) => { if (!Number.isFinite(ms)) return 'never'; const minutes = Math.round(ms / MINUTE); return minutes < 120 ? `${minutes} minutes ago` : `${Math.round(minutes / 60)} hours ago`; };

/** What is wrong, from what was seen. { key: sentence } */
const problemsIn = (seen, now = Date.now()) => {
  const wrong = {};
  const { api, ready, figures, backup, disks = [] } = seen;
  if (!api) wrong.api = 'The API does not answer. Nobody can order or bill. Use the paper bills until it is back.';
  else if (!ready) wrong.database = 'The API runs, but the database does not answer. Nobody can order or bill.';
  else if (!figures) wrong.figures = 'The API does not give its figures, so payments, bills and the worker are not being watched.';
  if (figures) {
    if (figures.worker.needed && age(figures.worker.at, now) > 5 * MINUTE) wrong.worker = `The worker was last seen ${spoken(age(figures.worker.at, now))}. Bills do not reach PRA and online payments are not confirmed.`;
    if (figures.payments.wrong) wrong.payments = `${figures.payments.wrong} paid order(s) do not match their payments. First: ${figures.payments.first}. Do not close the day before this is understood.`;
    if (figures.bills.waiting && figures.bills.oldest && age(figures.bills.oldest, now) > 30 * MINUTE) wrong.bills = `${figures.bills.waiting} bill(s) have not reached PRA. The oldest is from ${spoken(age(figures.bills.oldest, now))}.`;
    if (figures.jobs.failed) wrong.jobs = `${figures.jobs.failed} piece(s) of work for an outside service were given up. See Integrations.`;
    if (figures.emails.oldest && age(figures.emails.oldest, now) > 15 * MINUTE) wrong.emails = `Emails are not leaving. The oldest has waited since ${spoken(age(figures.emails.oldest, now))}. Customers may not get their sign-in codes.`;
    if (figures.errors.failed >= 5 && figures.errors.failed > figures.errors.requests * 0.01) wrong.errors = `${figures.errors.failed} of the last ${figures.errors.requests} requests failed inside the server. Last: ${figures.errors.last || 'unknown'}.`;
  }
  if (backup !== undefined) {
    if (!backup) wrong.backup = 'The backup program does not answer. New data is not being saved elsewhere.';
    else {
      if (backup.problem) wrong.backup = `Backups fail: ${backup.problem}`;
      else if (age(backup.lastLogAt || backup.startedAt, now) > 4 * MINUTE) wrong.backup = `The last backup was ${spoken(age(backup.lastLogAt, now))}.`;
      else if (backup.lastFullAt && age(backup.lastFullAt, now) > (backup.fullHours + 2) * 60 * MINUTE) wrong.backup = `The last full copy was ${spoken(age(backup.lastFullAt, now))}.`;
      if (backup.secondCopy && !backup.problem && age(backup.lastCopyAt || backup.startedAt, now) > 15 * MINUTE) wrong.secondCopy = `The second backup place got its last file ${spoken(age(backup.lastCopyAt, now))}.`;
    }
  }
  for (const { name, used } of disks) if (used === null) wrong[`disk-${name}`] = `The disk "${name}" cannot be read.`; else if (used >= 0.85) wrong[`disk-${name}`] = `The disk "${name}" is ${Math.round(used * 100)}% full. When it is full, the database stops.`;
  return wrong;
};

const AGAIN = 4 * 60 * MINUTE;
/**
 * Remembers what was told. A problem is told when it was seen twice in a row,
 * again after four hours, and once more when it is over. What failed to be
 * sent is tried again: call `told` only for what really left.
 */
const createWatch = ({ times = 2 } = {}) => {
  const open = new Map(); // key -> { text, since, seen, toldAt }
  return {
    next(problems, now = Date.now()) {
      const messages = [];
      for (const [key, text] of Object.entries(problems)) {
        const known = open.get(key) || { since: now, seen: 0 };
        Object.assign(known, { text, seen: known.seen + 1 }); open.set(key, known);
        if (known.seen >= times && (!known.toldAt || now - known.toldAt >= AGAIN)) messages.push({ key, kind: known.toldAt ? 'still' : 'new', text, since: new Date(known.since) });
      }
      for (const [key, known] of open) {
        if (key in problems) continue;
        if (known.toldAt) messages.push({ key, kind: 'over', text: known.text, since: new Date(known.since) }); else open.delete(key);
      }
      return messages;
    },
    told({ key, kind }, now = Date.now()) { if (kind === 'over') open.delete(key); else if (open.has(key)) open.get(key).toldAt = now; },
    open: () => [...open].filter(([, k]) => k.toldAt).map(([key, k]) => ({ key, text: k.text, since: new Date(k.since) })),
  };
};

module.exports = { problemsIn, createWatch };
