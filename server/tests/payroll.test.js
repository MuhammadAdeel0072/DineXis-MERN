// Pay on a real MongoDB: agreed pay, monthly slips, advances and payments.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, employ, open, ok, status, person, tally, mongoose } = require('./helpers/restaurant');
const { addDays } = require('../services/businessDay');

describe('Pay', { skip: real ? false : skipNote }, () => {
  let place; let manager; let chef; let month; let today;
  beforeEach(async () => {
    place = await open();
    manager = await employ(await person('manager'), 'Manager');
    chef = await employ(place.chef, 'Chef');
    today = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
    month = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  });
  const post = (url, body, who = place.admin) => as(who, 'POST', `/api/payroll${url}`, body);
  const term = (body, staff = chef) => as(place.admin, 'PUT', `/api/payroll/${staff.staffId}/term`, { from: month, ...body });
  const slip = async (staff = chef, m = month) => (await ok(as(place.admin, 'GET', `/api/payroll?month=${m}`))).slips.find((s) => s.staffId === staff.staffId);
  const draft = (body, staff = chef) => as(place.admin, 'PUT', `/api/payroll/${staff.staffId}/${month}`, body);
  const approve = async (expectedNet) => post(`/${chef.staffId}/${month}/approve`, { expectedNet: expectedNet ?? (await slip()).net });
  const work = (day, from, to) => ok(as(manager, 'POST', '/api/work/hours', { staffId: chef.staffId, day: `${month}-${day}`, from, to, reason: 'From the paper list' }));
  let n = 0;
  const pay = (body, staff = chef) => post(`/${staff.staffId}/pay`, { paidFrom: 'Bank', requestId: `pay-${n += 1}`, ...body });

  test('pay by month, day or hour comes from what was agreed and recorded', async () => {
    assert.deepEqual([(await slip()).term, (await slip()).net], [null, 0]);
    await work('02', '10:00', '18:00'); await work('03', '10:00', '15:30');
    await ok(term({ type: 'monthly', rate: 40000 }));
    assert.equal((await slip()).net, 40000);
    await ok(term({ type: 'daily', rate: 1500 }));
    assert.equal((await slip()).net, 3000);
    await ok(term({ type: 'hourly', rate: 200 }));
    assert.deepEqual([(await slip()).net, (await slip()).minutes, (await slip()).days], [2700, 810, 2]);
    for (const bad of [{ rate: -1 }, { rate: 'x' }, { rate: 5, type: 'yearly' }, { rate: 5, from: '2026-13' }]) assert.equal(await status(term(bad)), 400);
    await ok(term({ type: 'monthly', rate: 50000, from: today.slice(0, 7) }));
    assert.equal((await slip()).net, 2700, 'a rise does not change the month before');
  });

  test('lines, advances and payments add up, and nothing is paid twice', async () => {
    await ok(term({ type: 'monthly', rate: 40000 }));
    await ok(pay({ amount: 5000 })); // an advance
    assert.equal((await slip()).advanceOwed, 5000);
    assert.equal(await status(draft({ advanceTaken: 6000 })), 400);
    await ok(draft({ lines: [{ kind: 'add', label: 'Eid bonus', amount: 2000 }, { kind: 'deduct', label: 'Two days unpaid', amount: 1000 }], advanceTaken: 5000 }));
    assert.equal((await slip()).net, 36000);
    assert.equal(await status(pay({ month, amount: 1 })), 409, 'not approved');
    assert.equal(await status(approve(1)), 409, 'the owner saw another figure');
    await ok(approve());
    assert.equal(await status(draft({ lines: [] })), 409);
    await ok(pay({ month, amount: 16000 }));
    assert.deepEqual(tally(await Promise.all([pay({ month, amount: 20000 }), pay({ month, amount: 20000 })])), { 201: 1, 409: 1 });
    const done = await slip();
    assert.deepEqual([done.paid, done.due, done.advanceOwed], [36000, 0, 5000]);
    assert.equal((await slip(chef, today.slice(0, 7))).advanceOwed, 0);
    const again = { month, amount: 1, requestId: 'same' };
    assert.equal(await status(pay(again)), 409);
    // Pay is an expense of the owner's, hidden from managers.
    const { figures } = await ok(as(place.admin, 'GET', '/api/finance/days/today'));
    assert.equal(figures.expenses.byCategory.Salary, 41000);
    assert.equal((await ok(as(manager, 'GET', '/api/finance/days/today'))).figures.expenses.total, 0);
  });

  test('the same tap twice pays once', async () => {
    const both = await Promise.all([1, 2].map(() => pay({ amount: 700, requestId: 'one-tap' })));
    assert.ok(both.every((r) => r.status < 300));
    assert.equal((await slip()).advanceOwed, 700);
  });

  test('an approved slip keeps its figures, and its hours are locked', async () => {
    await work('02', '10:00', '18:00');
    await ok(term({ type: 'hourly', rate: 100 }));
    await ok(approve());
    assert.equal(await status(as(manager, 'POST', '/api/work/hours', { staffId: chef.staffId, day: `${month}-04`, from: '10:00', to: '12:00', reason: 'Late entry' })), 409);
    assert.equal(await status(term({ type: 'hourly', rate: 500 })), 409);
    await ok(as(place.admin, 'DELETE', `/api/staff/${chef.staffId}`)); // someone who left
    assert.deepEqual([(await slip()).net, (await slip()).name], [800, 'chef']);
    await ok(pay({ month, amount: 800 }));
    assert.equal(await status(post(`/${chef.staffId}/${month}/reopen`)), 409, 'already paid');
    const { expenses } = await ok(as(place.admin, 'GET', '/api/expenses'));
    await ok(as(place.admin, 'POST', `/api/expenses/${expenses[0]._id}/void`, { reason: 'Wrong account' }));
    assert.equal((await slip()).due, 800);
    await ok(post(`/${chef.staffId}/${month}/reopen`));
    assert.equal((await slip()).status, 'draft');
  });

  test('an advance that was held back cannot be cancelled under the slip', async () => {
    await ok(term({ rate: 40000 }));
    await ok(pay({ amount: 5000 }));
    await ok(draft({ advanceTaken: 5000 }));
    await ok(approve());
    const { expenses } = await ok(as(place.admin, 'GET', '/api/expenses'));
    assert.equal(await status(as(place.admin, 'POST', `/api/expenses/${expenses[0]._id}/void`, { reason: 'Never given' })), 409);
  });

  test('the month must be over, and nobody still clocked in', async () => {
    assert.equal(await status(post(`/${chef.staffId}/${today.slice(0, 7)}/approve`, { expectedNet: 0 })), 409);
    await mongoose.connection.collection('attendances').insertOne({ staff: new mongoose.Types.ObjectId(chef.staffId), day: `${month}-05`, inAt: new Date(`${month}-05T08:00:00Z`), open: true, source: 'clock', changes: [] });
    assert.equal(await status(approve(0)), 409);
  });

  test('only the owner sees pay; staff see their own approved slips', async () => {
    await ok(term({ rate: 40000 }));
    for (const who of [manager, chef]) for (const url of [`?month=${month}`, `/${chef.staffId}/${month}/pdf`]) assert.equal(await status(as(who, 'GET', `/api/payroll${url}`)), 403);
    const own = async (who = chef) => (await ok(as(who, 'GET', '/api/work/me'))).slips;
    assert.deepEqual(await own(), []);
    await ok(approve());
    assert.deepEqual((await own()).map((s) => [s.month, s.net, s.due]), [[month, 40000, 40000]]);
    assert.deepEqual(await own(manager), []);
    assert.equal(await status(as(chef, 'GET', `/api/work/me/slips/${month}/pdf`)), 200);
    assert.equal(await status(as(manager, 'GET', `/api/work/me/slips/${month}/pdf`)), 404);
    assert.ok((await ok(as(manager, 'GET', '/api/audit'))).entries.every((e) => e.action !== 'staff.salary'));
    for (const url of [`/${chef.staffId}/${month}/pdf`, `/export/${month}/pdf`, `/export/${month}/excel`]) assert.equal(await status(as(place.admin, 'GET', `/api/payroll${url}`)), 200, url);
  });

  test('hours at two branches are paid on one slip', async () => {
    const north = await ok(as(place.admin, 'POST', '/api/branches', { name: 'North' }));
    await work('02', '10:00', '18:00');
    await ok(as(place.admin, 'PUT', `/api/staff/${chef.staffId}`, { branchId: north._id }));
    await ok(as({ ...place.admin, branch: north._id }, 'POST', '/api/work/hours', { staffId: chef.staffId, day: `${month}-03`, from: '10:00', to: '18:00', reason: 'From the paper list' }));
    await ok(term({ type: 'daily', rate: 1000 }));
    const seen = async (branch) => (await ok(as({ ...place.admin, branch }, 'GET', `/api/payroll?month=${month}`))).slips.filter((s) => s.staffId === chef.staffId).map((s) => s.net);
    assert.deepEqual([await seen('all'), await seen(north._id), await seen('main')], [[2000], [2000], []]);
  });
});
