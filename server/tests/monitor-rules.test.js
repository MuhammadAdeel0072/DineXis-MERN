// When the monitor speaks, and when it does not.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { problemsIn, createWatch } = require('../services/watch');

const now = Date.parse('2026-12-28T18:00:00Z');
const ago = (minutes) => new Date(now - minutes * 60000);
const well = () => ({
  api: {}, ready: { ready: true }, disks: [{ name: 'data', used: 0.5 }],
  figures: { worker: { needed: true, at: ago(0) }, payments: { wrong: 0 }, bills: { waiting: 0, oldest: null }, jobs: { failed: 0 }, emails: { oldest: null }, errors: { requests: 1000, failed: 0 } },
  backup: { problem: null, lastLogAt: ago(1), lastFullAt: ago(60), lastCopyAt: ago(1), secondCopy: true, fullHours: 24 },
});
const keys = (change) => { const seen = well(); change(seen); return Object.keys(problemsIn(seen, now)); };

test('nothing to say when all is well', () => assert.deepEqual(keys(() => {}), []));
test('each failure has its own message, and one cause is not told twice', () => {
  assert.deepEqual(keys((s) => { s.api = null; s.ready = null; s.figures = null; }), ['api']);
  assert.deepEqual(keys((s) => { s.ready = null; s.figures = null; }), ['database']);
  assert.deepEqual(keys((s) => { s.figures = null; }), ['figures']);
  assert.deepEqual(keys((s) => { s.figures.worker.at = ago(4.9); }), []);
  assert.deepEqual(keys((s) => { s.figures.worker.at = ago(5.1); }), ['worker']);
  assert.deepEqual(keys((s) => { s.figures.worker = { needed: true, at: null }; }), ['worker'], 'it never ran');
  assert.deepEqual(keys((s) => { s.figures.worker = { needed: false, at: null }; }), []);
  assert.deepEqual(keys((s) => { s.figures.payments = { wrong: 1, first: 'DX-1' }; }), ['payments']);
  assert.deepEqual(keys((s) => { s.figures.bills = { waiting: 2, oldest: ago(29) }; }), []);
  assert.deepEqual(keys((s) => { s.figures.bills = { waiting: 2, oldest: ago(31) }; }), ['bills']);
  assert.deepEqual(keys((s) => { s.figures.jobs.failed = 1; }), ['jobs']);
  assert.deepEqual(keys((s) => { s.figures.emails.oldest = ago(16); }), ['emails']);
  assert.deepEqual(keys((s) => { s.figures.errors.failed = 9; }), [], 'fewer than one in a hundred');
  assert.deepEqual(keys((s) => { s.figures.errors.failed = 11; }), ['errors']);
  assert.deepEqual(keys((s) => { s.disks[0].used = 0.86; }), ['disk-data']);
  assert.deepEqual(keys((s) => { s.disks[0].used = null; }), ['disk-data']);
});
test('backups that stop, fail or miss their second place are told', () => {
  assert.deepEqual(keys((s) => { s.backup = null; }), ['backup']);
  assert.deepEqual(keys((s) => { s.backup = undefined; }), [], 'not configured');
  assert.deepEqual(keys((s) => { s.backup.problem = 'no space'; }), ['backup']);
  assert.deepEqual(keys((s) => { s.backup.lastLogAt = ago(4.5); }), ['backup']);
  assert.deepEqual(keys((s) => { s.backup.lastFullAt = ago(27 * 60); }), ['backup']);
  assert.deepEqual(keys((s) => { s.backup.lastCopyAt = ago(16); }), ['secondCopy']);
});
test('told when seen twice, once, again after four hours, and when it is over', () => {
  const watch = createWatch(); let at = now;
  const step = (problems, minutes = 0.5) => { at += minutes * 60000; const messages = watch.next(problems, at); messages.forEach((m) => watch.told(m, at)); return messages.map((m) => m.kind).join(); };
  assert.equal(step({ api: 'down' }), '');
  assert.equal(step({}), '', 'one missed answer is not told');
  assert.equal(step({ api: 'down' }), ''); assert.equal(step({ api: 'down' }), 'new'); assert.equal(step({ api: 'down' }), '');
  assert.equal(step({ api: 'down' }, 241), 'still');
  assert.equal(step({}), 'over'); assert.equal(step({}), '');
});
test('an alert that could not be sent is tried again', () => {
  const watch = createWatch();
  watch.next({ api: 'down' }, now);
  assert.equal(watch.next({ api: 'down' }, now + 1).length, 1);
  assert.equal(watch.next({ api: 'down' }, now + 2).length, 1);
});
