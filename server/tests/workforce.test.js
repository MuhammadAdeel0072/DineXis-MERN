// Roster, time clock, hours, leave, permissions and checklists on a real MongoDB.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, employ, open, ok, status, person, request, login, tally, mongoose } = require('./helpers/restaurant');
const { addDays } = require('../services/businessDay');

describe('Workforce', { skip: real ? false : skipNote }, () => {
  let place; let manager; let cashier; let chef; let today;
  beforeEach(async () => {
    place = await open();
    manager = await employ(await person('manager'), 'Manager');
    cashier = await employ(await person('cashier'), 'Cashier');
    chef = await employ(place.chef, 'Chef');
    today = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
  });
  const plan = (who, staff, day, from = '10:00', to = '18:00') => as(who, 'POST', '/api/work/roster', { staffId: staff.staffId, day, from, to });
  const mine = (who) => ok(as(who, 'GET', '/api/work/me'));
  const enter = (who, staff, day, from, to, reason = 'Forgot to clock') => as(who, 'POST', '/api/work/hours', { staffId: staff.staffId, day, from, to, reason });
  const hours = async (from, to = from, who = manager) => (await ok(as(who, 'GET', `/api/work/hours?from=${from}&to=${to}`))).people;
  const of = (people, staff) => people.find((p) => p.staff._id === staff.staffId);

  describe('Roster', () => {
    test('staff see a shift once it is published', async () => {
      const day = addDays(today, 1);
      const shift = await ok(plan(manager, chef, day));
      assert.deepEqual((await mine(chef)).shifts, []);
      assert.equal((await ok(as(manager, 'POST', '/api/work/roster/publish', { from: day, to: day }))).published, 1);
      assert.deepEqual((await mine(chef)).shifts.map((s) => [s.day, s.from, s.to]), [[day, '10:00', '18:00']]);
      await ok(as(manager, 'PUT', `/api/work/roster/${shift._id}`, { day, from: '12:00', to: '20:00' }));
      assert.equal((await mine(chef)).shifts[0].from, '12:00');
      await ok(as(manager, 'DELETE', `/api/work/roster/${shift._id}`));
      assert.deepEqual((await mine(chef)).shifts, []);
    });

    test('nobody is planned twice at one time, also over midnight or at the same moment', async () => {
      const day = addDays(today, 1);
      await ok(plan(manager, chef, day, '18:00', '02:00'));
      assert.equal(await status(plan(manager, chef, day, '23:00', '23:30')), 409);
      const both = await Promise.all([plan(manager, chef, day, '08:00', '12:00'), plan(manager, chef, day, '09:00', '13:00')]);
      assert.deepEqual(tally(both), { 201: 1, 409: 1 });
      for (const [from, to] of [['10:00', '10:00'], ['25:00', '10:00'], [undefined, '10:00']]) assert.equal(await status(as(manager, 'POST', '/api/work/roster', { staffId: chef.staffId, day, from, to })), 400);
    });

    test('managers plan the people below them; the owner plans everyone', async () => {
      const day = addDays(today, 1);
      assert.equal(await status(plan(manager, manager, day)), 403);
      assert.equal(await status(plan(cashier, chef, day)), 403);
      assert.equal(await status(plan(place.admin, manager, day)), 201);
    });

    test('a week is copied, and what does not fit is named', async () => {
      const monday = addDays(today, 7); const next = addDays(monday, 7);
      await ok(plan(manager, chef, monday)); await ok(plan(manager, cashier, addDays(monday, 2)));
      await ok(plan(manager, chef, next));
      const result = await ok(as(manager, 'POST', '/api/work/roster/copy', { from: monday, to: next }));
      assert.equal(result.copied, 1);
      assert.match(result.skipped[0], /already has a shift/);
      const { shifts } = await ok(as(manager, 'GET', `/api/work/roster?from=${next}&to=${addDays(next, 6)}`));
      assert.deepEqual(shifts.map((s) => s.day), [next, addDays(next, 2)]);
    });
  });

  describe('Time clock', () => {
    const clock = (staff, action, pin = '4321') => as(cashier, 'POST', '/api/work/clock', { staffId: staff.staffId, pin, action });
    const setPin = (who, staff, pin = '4321') => as(who, 'PUT', `/api/work/pins/${staff.staffId}`, { pin });

    test('in and out with a PIN, once each', async () => {
      assert.equal(await status(clock(chef, 'in')), 409, 'no PIN yet');
      await ok(setPin(manager, chef));
      assert.equal(await status(clock(chef, 'out')), 409);
      assert.deepEqual(tally(await Promise.all([clock(chef, 'in'), clock(chef, 'in')])), { 200: 1, 409: 1 });
      const { people } = await ok(as(cashier, 'GET', '/api/work/clock'));
      const row = people.find((p) => p._id === chef.staffId);
      assert.ok(row.since && row.hasPin);
      assert.ok(!JSON.stringify(people).includes('pinHash'));
      await ok(clock(chef, 'out'));
      assert.equal(of(await hours(today), chef).days[0].entries.length, 1);
    });

    test('a wrong PIN is refused, and five of them lock it, even all at once', async () => {
      await ok(setPin(manager, chef));
      assert.equal(await status(clock(chef, 'in', '0000')), 403);
      await Promise.all(Array.from({ length: 6 }, () => clock(chef, 'in', '1111')));
      assert.equal(await status(clock(chef, 'in')), 429);
      await ok(setPin(manager, chef, '9876')); // a new one opens it again
      await ok(clock(chef, 'in', '9876'));
    });

    test('a PIN is set by a manager for those below, or by the person', async () => {
      assert.equal(await status(setPin(manager, manager)), 403);
      assert.equal(await status(setPin(cashier, chef)), 403);
      for (const pin of ['12', '1234567', 'abcd', 1234]) assert.equal(await status(setPin(manager, chef, pin)), 400);
      await ok(as(manager, 'PUT', '/api/work/me/pin', { pin: '5555' }));
      await ok(clock(manager, 'in', '5555'));
      const stored = JSON.stringify(await mongoose.connection.collection('auditlogs').find().toArray());
      assert.ok(!stored.includes('5555'));
      assert.ok(!JSON.stringify(await ok(as(place.admin, 'GET', '/api/staff'))).includes('pinHash'));
    });
  });

  describe('Hours', () => {
    test('a manager corrects hours with a reason; what was there is kept', async () => {
      const day = addDays(today, -1);
      assert.equal(await status(enter(manager, chef, day, '10:00', '18:00', '')), 400);
      const entry = await ok(enter(manager, chef, day, '10:00', '18:00'));
      assert.equal(await status(enter(manager, chef, day, '17:00', '19:00')), 409);
      assert.equal(await status(enter(manager, chef, addDays(today, 1), '10:00', '18:00')), 400);
      assert.equal(await status(enter(manager, manager, day, '10:00', '18:00')), 403, 'not their own');
      await ok(as(manager, 'PUT', `/api/work/hours/${entry._id}`, { day, from: '10:00', to: '16:30', reason: 'Left early' }));
      const row = of(await hours(day), chef);
      assert.equal(row.totals.minutes, 390);
      assert.deepEqual(row.days[0].entries[0].changes.map((c) => c.reason), ['Forgot to clock', 'Left early']);
      assert.equal(new Date(row.days[0].entries[0].changes[1].outAt) - new Date(row.days[0].entries[0].changes[1].inAt), 8 * 3600000);
      await ok(as(manager, 'POST', `/api/work/hours/${entry._id}/remove`, { reason: 'Wrong person' }));
      assert.equal(of(await hours(day), chef).totals.minutes, 0);
      assert.equal((await ok(as(manager, 'GET', '/api/audit?area=attendance'))).total, 3);
    });

    test('planned and worked are compared: late, absent, off', async () => {
      const [a, b, c] = [addDays(today, -4), addDays(today, -3), addDays(today, -2)];
      for (const day of [a, b, c]) await ok(plan(manager, chef, day));
      await ok(as(manager, 'POST', '/api/work/roster/publish', { from: a, to: c }));
      await ok(enter(manager, chef, a, '10:20', '18:00'));
      await ok(enter(manager, chef, b, '10:00', '18:00'));
      const { totals, days } = of(await hours(a, c), chef);
      assert.deepEqual([totals.days, totals.absences, totals.late, totals.minutes], [2, 1, 1, 460 + 480]);
      assert.equal(days[0].lateBy, 20);
      const report = await ok(as(place.admin, 'GET', `/api/reports/staff?startDate=${a}&endDate=${c}`));
      assert.deepEqual(report.find((s) => s.id === chef.id).attendance, { Present: 1, Absent: 1, Late: 1, total: 3 });
    });
  });

  describe('Leave', () => {
    const ask = (who, from, to = from) => as(who, 'POST', '/api/work/me/leave', { from, to, reason: 'Wedding' });
    const decide = (who, id, body) => as(who, 'POST', `/api/work/leave/${id}/decide`, body);

    test('asked by the person, decided by someone else, and kept free in the roster', async () => {
      const [from, to] = [addDays(today, 3), addDays(today, 4)];
      assert.equal(await status(ask(chef, addDays(today, -1))), 400);
      const request1 = await ok(ask(chef, from, to));
      assert.equal(await status(ask(chef, to)), 409);
      const shift = await ok(plan(manager, chef, to));
      assert.equal(await status(decide(manager, request1._id, { approve: true })), 400, 'paid or not?');
      assert.equal(await status(decide(manager, request1._id, { approve: true, paid: true })), 409, 'planned to work');
      await ok(as(manager, 'DELETE', `/api/work/roster/${shift._id}`));
      await ok(decide(manager, request1._id, { approve: true, paid: true }));
      assert.equal(await status(plan(manager, chef, from)), 409);
      assert.deepEqual((await mine(chef)).leave.map((l) => [l.status, l.paid]), [['approved', true]]);
      assert.equal(await status(as(chef, 'POST', `/api/work/me/leave/${request1._id}/cancel`)), 409);
      await ok(decide(manager, request1._id, { approve: false, answer: 'Plans changed' }));
      await ok(plan(manager, chef, from));
    });

    test('nobody decides their own; a waiting one can be taken back', async () => {
      const own = await ok(ask(manager, addDays(today, 3)));
      assert.equal(await status(decide(manager, own._id, { approve: true, paid: true })), 403);
      assert.equal(await status(decide(cashier, own._id, { approve: true, paid: true })), 403);
      assert.equal(await status(as(chef, 'POST', `/api/work/me/leave/${own._id}/cancel`)), 404);
      await ok(as(manager, 'POST', `/api/work/me/leave/${own._id}/cancel`));
      assert.equal(await status(decide(place.admin, own._id, { approve: true, paid: true })), 409);
    });
  });

  test('my own page works for every staff role, also on leave, and not for customers', async () => {
    for (const who of [manager, cashier, chef]) assert.equal((await mine(who)).staff.name, who.name);
    assert.equal((await mine(place.admin)).staff, null, 'an owner may have no staff record');
    assert.equal(await status(as(place.customer, 'GET', '/api/work/me')), 403);
    await ok(as(place.admin, 'PUT', `/api/staff/${chef.staffId}`, { status: 'On Leave' }));
    await mine(chef);
    for (const url of ['/api/work/roster?from=2026-01-01&to=2026-01-02', '/api/work/hours?from=2026-01-01&to=2026-01-02', '/api/work/leave']) {
      assert.equal(await status(as(cashier, 'GET', url)), 403, url);
    }
  });

  describe('Permissions of one person', () => {
    const change = (who, staff, allowed) => as(who, 'PUT', `/api/staff/${staff.staffId}/permissions`, { allowed });
    const read = (staff) => ok(as(place.admin, 'GET', `/api/staff/${staff.staffId}/permissions`));

    test('the owner gives and takes single permissions, which count at once', async () => {
      const usual = (await read(cashier)).permissions.filter((p) => p.allowed).map((p) => p.key);
      assert.ok(usual.includes('pos.use') && !usual.includes('stock.manage'));
      assert.equal(await status(as(cashier, 'GET', '/api/stock/ingredients')), 403);
      await ok(change(place.admin, cashier, [...usual.filter((k) => k !== 'pos.use'), 'stock.record', 'stock.manage']));
      assert.equal(await status(as(cashier, 'GET', '/api/shifts')), 403);
      assert.equal(await status(as(cashier, 'GET', '/api/stock/ingredients')), 200);
      const { body } = await login(cashier.email, 'cashier-password');
      assert.deepEqual([body.permissions.includes('pos.use'), body.permissions.includes('stock.manage')], [false, true]);
      const other = await person('cashier', 'cashier2');
      assert.equal(await status(as(other, 'GET', '/api/shifts')), 200, 'nobody else changed');
      const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=access'));
      assert.match(entries[0].summary, /stock/i);
    });

    test('only the owner, only what fits the role, and a new role starts afresh', async () => {
      assert.equal(await status(change(manager, cashier, [])), 403);
      for (const allowed of [['owner'], ['staff.invite'], ['nonsense'], ['stock.manage'], 'pos.use']) assert.equal(await status(change(place.admin, cashier, allowed)), 400, String(allowed));
      await ok(change(place.admin, cashier, ['pos.use', 'stock.record', 'stock.manage']));
      await ok(as(place.admin, 'PUT', `/api/staff/${cashier.staffId}`, { role: 'Waiter' }));
      const waiter = (await read(cashier)).permissions.filter((p) => p.allowed).map((p) => p.key);
      assert.deepEqual([waiter.includes('tables.use'), waiter.includes('stock.manage'), waiter.includes('pos.use')], [true, false, false]);
    });

    test('signing someone out everywhere ends their sessions', async () => {
      await ok(as(place.admin, 'POST', `/api/staff/${cashier.staffId}/signout`));
      assert.equal(await status(as(cashier, 'GET', '/api/auth/profile')), 401);
      assert.ok((await login(cashier.email, 'cashier-password')).body.token);
      assert.equal(await status(as(manager, 'POST', `/api/staff/${chef.staffId}/signout`)), 403);
    });
  });

  test('a waiter signs in, takes orders at tables, and handles no money', async () => {
    const { staff } = await ok(as(manager, 'POST', '/api/staff', { name: 'Omar', email: 'omar@example.test', phone: '03001112223', role: 'Waiter' }));
    const { otp } = await mongoose.connection.collection('otps').findOne({ email: staff.email });
    const waiter = await ok(request('POST', '/api/auth/staff/setup-password', { body: { email: staff.email, otp, password: 'a-password' } }));
    assert.equal(waiter.role, 'waiter');
    const table = await ok(as(manager, 'POST', '/api/tables', { number: '1', seats: 2 }));
    const { order } = await ok(as(waiter, 'POST', `/api/tables/${table._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
    for (const [method, url, body] of [['POST', `/api/pos/orders/${order._id}/pay`, { method: 'cash' }], ['GET', '/api/orders?page=1'], ['GET', '/api/shifts'], ['GET', '/api/finance/days/today'], ['GET', '/api/staff']]) {
      assert.equal(await status(as(waiter, method, url, body)), 403, url);
    }
  });

  describe('Checklists', () => {
    const LIST = { name: 'Opening', when: 'opening', items: ['Check the fridge', 'Count the drawer'] };
    test('the owner writes them; staff tick them off for the day', async () => {
      assert.equal(await status(as(manager, 'POST', '/api/checklists', LIST)), 403);
      assert.equal(await status(as(place.admin, 'POST', '/api/checklists', { ...LIST, items: [] })), 400);
      const list = await ok(as(place.admin, 'POST', '/api/checklists', LIST));
      const [first, second] = list.items;
      const tick = (who, item, done = true) => as(who, 'POST', `/api/checklists/${list._id}/items/${item._id}/tick`, { done });
      assert.deepEqual(tally(await Promise.all([tick(cashier, first), tick(chef, first)])), { 200: 2 });
      const now = async (who = manager, query = '') => (await ok(as(who, 'GET', `/api/checklists${query}`))).checklists[0].items.map((i) => Boolean(i.done));
      assert.deepEqual(await now(), [true, false]);
      await ok(tick(manager, first, false));
      await ok(tick(chef, second));
      assert.deepEqual(await now(), [false, true]);
      assert.deepEqual(await now(manager, `?day=${addDays(today, -1)}`), [false, false]);
      assert.equal(await status(as(place.customer, 'GET', '/api/checklists')), 403);
      // A changed text keeps the ticks of the items that stay.
      await ok(as(place.admin, 'PUT', `/api/checklists/${list._id}`, { ...LIST, items: [{ _id: second._id, text: 'Count the cash' }, 'Lights on'] }));
      assert.deepEqual(await now(), [true, false]);
      await ok(as(place.admin, 'DELETE', `/api/checklists/${list._id}`));
      assert.deepEqual((await ok(as(manager, 'GET', '/api/checklists'))).checklists, []);
    });
  });
});
