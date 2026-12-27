// Phase 2 on a real MongoDB: the day's money, matching accounts, and closing.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, deliver, person, tally, mongoose, outbox } = require('./helpers/restaurant');

describe('Closing the day', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let day;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
    // A day that began at least an hour ago and lasts at least ten more, so no
    // test runs across the start of a day.
    const timezone = ['Asia/Karachi', 'America/New_York', 'Pacific/Auckland'].find((zone) => {
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
      return hour >= 1 && hour < 14;
    });
    await ok(as(place.admin, 'PUT', '/api/settings', { timezone, businessDayStartHour: 0 }));
    day = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
  });
  const shift = (d, days) => new Date(Date.parse(d) + days * 86400000).toISOString().slice(0, 10);
  const openShift = (who = cashier, openingFloat = 1000) => as(who, 'POST', '/api/shifts', { openingFloat });
  const count = (countedCash, who = cashier) => as(who, 'POST', '/api/shifts/current/close', { countedCash });
  const sale = async (payment = { method: 'cash', tendered: 1000 }, who = cashier) => (await ok(as(who, 'POST', '/api/pos/orders', {
    orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', payment,
  }))).order;
  const easypaisa = (reference) => sale({ method: 'EasyPaisa', reference, received: true });
  const finish = async (order) => { await cook(place, order._id); await ok(as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' })); };
  const spend = (fields, who = manager) => as(who, 'POST', '/api/expenses', { title: 'Milk', amount: 200, category: 'Ingredients', paidFrom: 'Bank', ...fields });
  const refund = (order, body) => as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'transfer', ...body });
  const match = (body, who = manager) => as(who, 'POST', '/api/finance/reconciliations', { day, account: 'EasyPaisa', moneyOut: 0, ...body });
  const look = (d = day, who = manager) => ok(as(who, 'GET', `/api/finance/days/${d}`));
  const close = (body = {}, who = manager) => as(who, 'POST', '/api/finance/closings', { day, ...body });
  const keys = (view) => view.checks.map((c) => c.key).sort();
  // Reasons for everything that may be left open.
  const closeAnyway = async (who = manager, d = day) => {
    const { checks } = await look(d, who);
    return close({ day: d, reasons: Object.fromEntries(checks.filter((c) => !c.mustFix).map((c) => [c.key, 'Will be done tomorrow'])) }, who);
  };

  describe('The day so far', () => {
    test('shows every rupee once: sales, tax, refunds, expenses and each account', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10 }));
      await ok(openShift());
      await sale({ method: 'cash', tendered: 1100 });
      const second = await easypaisa('TRX-1');
      await ok(refund(second, { amount: 110 }));
      await ok(spend({ paidFrom: 'EasyPaisa', amount: 90 }));
      await ok(spend({ paidFrom: 'drawer', amount: 50 }, cashier));
      const { figures } = await look(day, place.admin);
      assert.deepEqual(figures.sales, { received: 2200, tax: 190, refunds: 110, net: 1900, payments: 2 });
      const account = (name) => figures.accounts.find((a) => a.account === name);
      assert.deepEqual(account('cash'), { account: 'cash', payments: 1, received: 1100, refunds: 0, expenses: 50, net: 1050 });
      assert.deepEqual(account('EasyPaisa'), { account: 'EasyPaisa', payments: 1, received: 1100, refunds: 110, expenses: 90, net: 900 });
      assert.deepEqual([figures.expenses.total, figures.expenses.byCategory], [140, { Ingredients: 140 }]);
      assert.equal(figures.profit.result, 1760);
      assert.deepEqual([figures.orders.placed, figures.orders.cancelled], [2, 0]);
    });

    test('a manager sees sales and cash, not salaries or profit; a cashier sees none of it', async () => {
      await ok(spend({ category: 'Salary', amount: 5000.25 }, place.admin));
      await ok(spend());
      const { figures } = await look();
      assert.deepEqual([figures.profit, figures.expenses.total], [undefined, 200]);
      assert.equal(JSON.stringify(figures).includes('5200.25'), false, 'nor by subtraction');
      assert.equal(JSON.stringify(figures).includes('5000.25'), false);
      assert.equal((await look(day, place.admin)).figures.expenses.total, 5200.25);
      for (const url of [`/api/finance/days/${day}`, '/api/finance/closings', '/api/finance/profit']) {
        for (const who of [cashier, place.chef, place.rider, place.customer]) assert.equal(await status(as(who, 'GET', url)), 403, url);
      }
      assert.equal(await status(as(manager, 'GET', '/api/finance/profit')), 403);
    });

    test('cash is traced to a drawer, a rider or nobody', async () => {
      await ok(openShift());
      await sale();
      const order = await place.order();
      await cook(place, order._id);
      await deliver(place, order._id);
      const before = (await look()).figures.cash;
      assert.deepEqual([before.received, before.inDrawers, before.withRiders, before.noDrawer], [1500, 1000, 500, 0]);
      await ok(as(cashier, 'POST', `/api/delivery/riders/${place.rider.id}/settle`, { expectedCash: 500, receivedCash: 500 }));
      const after = (await look()).figures.cash;
      assert.deepEqual([after.received, after.inDrawers, after.fromRiders, after.withRiders], [1500, 1000, 500, 0]);
    });
  });

  describe('Matching accounts', () => {
    test('the statement is compared with what was recorded', async () => {
      const first = await easypaisa('TRX-1');
      await easypaisa('TRX-2');
      await ok(refund(first, { amount: 100 }));
      const saved = await ok(match({ moneyIn: 2000, moneyOut: 100 }));
      assert.deepEqual([saved.expectedIn, saved.expectedOut, saved.difference, saved.status], [2000, 100, 0, 'done']);
      assert.equal(await status(match({ moneyIn: 2000 }, cashier)), 403);
      assert.equal(await status(match({ moneyIn: 2000, account: 'cash' })), 400);
      assert.equal(await status(match({ moneyIn: 'all of it' })), 400);
    });

    test('a difference needs a reason and another person, even when in and out cancel each other', async () => {
      await easypaisa('TRX-1');
      assert.equal(await status(match({ moneyIn: 900 })), 400);
      const saved = await ok(match({ moneyIn: 1100, moneyOut: 100, reason: 'Unknown sender' }));
      assert.deepEqual([saved.difference, saved.status], [0, 'review']);
      const approve = (who) => as(who, 'POST', `/api/finance/reconciliations/${saved._id}/approve`, { note: 'Seen' });
      assert.equal(await status(approve(manager)), 403);
      assert.equal(await status(approve(cashier)), 403);
      assert.equal((await ok(approve(place.admin))).status, 'done');
      assert.equal(await status(approve(place.admin)), 409);
    });

    test('money that moves afterwards makes the match out of date', async () => {
      await easypaisa('TRX-1');
      await ok(match({ moneyIn: 1000 }));
      assert.equal(keys(await look()).includes('accounts_unmatched'), false);
      await easypaisa('TRX-2');
      assert.ok(keys(await look()).includes('accounts_unmatched'));
      await ok(match({ moneyIn: 2000 }));
      assert.equal(keys(await look()).includes('accounts_unmatched'), false);
    });
  });

  describe('Before closing', () => {
    test('an open drawer or an unapproved difference stops a manager', async () => {
      await ok(openShift());
      await finish(await sale());
      assert.deepEqual(keys(await look()), ['open_shifts']);
      assert.equal(await status(closeAnyway()), 409);
      const { _id } = await ok(count(1500)); // Rs 500 is missing
      const view = await look();
      assert.deepEqual([keys(view), view.figures.cash.difference], [['shift_differences'], -500]);
      assert.equal(await status(closeAnyway()), 409);
      await ok(as(cashier, 'POST', `/api/shifts/${_id}/reason`, { reason: 'Gave wrong change' }));
      await ok(as(manager, 'POST', `/api/shifts/${_id}/approve`));
      const closed = await ok(close());
      assert.deepEqual([closed.status, closed.figures.cash.difference], ['closed', -500]);
    });

    test('a manager can count the drawer of someone who left, and a third person approves', async () => {
      await ok(openShift());
      const { shift: { _id } } = await ok(as(cashier, 'GET', '/api/shifts/current'));
      const countFor = (who, countedCash = 900) => as(who, 'POST', `/api/shifts/${_id}/close`, { countedCash, reason: 'Cashier went home ill' });
      assert.equal(await status(countFor(cashier)), 403);
      const shut = await ok(countFor(manager));
      assert.deepEqual([shut.status, shut.difference, shut.closedBy], ['review', -100, manager.id]);
      assert.equal(await status(as(manager, 'POST', `/api/shifts/${_id}/approve`)), 403);
      await ok(as(place.admin, 'POST', `/api/shifts/${_id}/approve`));
      assert.equal(await status(countFor(manager)), 409);
    });

    test('what is left open needs a reason, and the reason is kept', async () => {
      await place.order({ paymentMethod: 'EasyPaisa', paymentReference: 'WAITING' });
      const cash = await place.order();
      await cook(place, cash._id);
      await deliver(place, cash._id);
      const due = await easypaisa('TRX-9');
      await ok(as(manager, 'POST', `/api/orders/${due._id}/cancel`, { reason: 'Kitchen closed' }));
      assert.deepEqual(keys(await look()), ['accounts_unmatched', 'refunds_due', 'rider_cash', 'transfers_unchecked', 'unfinished_orders']);
      assert.equal(await status(close()), 409);
      assert.equal(await status(close({ reasons: { rider_cash: 'Rider is late' } })), 409);
      const closed = await ok(closeAnyway());
      assert.equal(closed.leftOpen.length, 5);
      assert.ok(closed.leftOpen.every((c) => c.reason === 'Will be done tomorrow' && c.count >= 1));
    });

    test('an owner working alone can close with a difference nobody else can approve', async () => {
      await ok(openShift(place.admin));
      await ok(count(900, place.admin));
      const closed = await ok(closeAnyway(place.admin));
      assert.deepEqual(closed.leftOpen.map((c) => c.key), ['shift_differences']);
    });

    test('only managers and the owner close, once, and never a day that has not begun', async () => {
      assert.equal(await status(close({}, cashier)), 403);
      assert.equal(await status(close({ day: shift(day, 1) })), 400);
      assert.equal(await status(close({ day: 'today' })), 400);
      assert.deepEqual(tally(await Promise.all([1, 2, 3].map(() => close()))), { 201: 1, 409: 2 });
    });
  });

  describe('After closing', () => {
    test('later money counts for the next day, and the closed figures stay the same', async () => {
      const order = await easypaisa('TRX-1');
      await finish(order);
      await ok(match({ moneyIn: 1000 }));
      const closed = await ok(close());
      assert.equal(closed.figures.sales.net, 1000);
      await easypaisa('TRX-2');
      await ok(refund(order, { amount: 400 }));
      await ok(spend());
      const next = await look(shift(day, 1), place.admin);
      assert.deepEqual([next.figures.sales.received, next.figures.sales.refunds, next.figures.expenses.total], [1000, 400, 200]);
      const again = await look();
      assert.deepEqual([again.closing.figures.sales, again.stillMatches], [closed.figures.sales, true]);
      const report = (d) => ok(as(place.admin, 'GET', `/api/reports/sales?date=${d}`));
      assert.deepEqual([(await report(day)).totalSales, (await report(shift(day, 1))).totalSales], [1000, 600]);
      assert.equal((await look()).openDay, shift(day, 1));
    });

    test('nothing can be put into a closed day or changed in it', async () => {
      const expense = await ok(spend());
      await ok(closeAnyway());
      assert.equal(await status(spend({ day })), 409);
      assert.equal(await status(match({ moneyIn: 0 })), 409);
      await ok(as(manager, 'POST', `/api/expenses/${expense._id}/void`, { reason: 'Entered twice' }));
      assert.equal((await look(day, place.admin)).figures.expenses.total, 200);
      assert.equal((await look(shift(day, 1), place.admin)).figures.expenses.total, -200, 'corrected by a new entry');
      const DayClose = require('../models/DayClose');
      await assert.rejects(DayClose.updateOne({}, { $set: { note: 'x' } }));
      await assert.rejects(DayClose.deleteMany({}));
      const doc = await DayClose.findOne();
      doc.note = 'x';
      await assert.rejects(doc.save());
    });

    test('a record changed behind the app\'s back is noticed', async () => {
      await easypaisa('TRX-1');
      await ok(closeAnyway());
      assert.equal((await look()).stillMatches, true);
      await mongoose.connection.collection('payments').updateOne({}, { $set: { amount: 1 } });
      assert.equal((await look()).stillMatches, false);
    });

    test('sales and closing at the same moment always agree', async () => {
      const work = [close(), ...['SAME-1', 'SAME-2', 'SAME-3', 'SAME-4'].map((r) => easypaisa(r))];
      const [closed] = await Promise.all(work);
      const received = closed.status === 201 ? closed.body.figures.sales.received : 0;
      const [today, next] = [await look(), await look(shift(day, 1))];
      if (closed.status === 201) {
        assert.equal(today.stillMatches, true);
        assert.equal(received + next.figures.sales.received, 4000);
      } else assert.equal(today.figures.sales.received, 4000);
    });

    test('a day that was forgotten can still be closed, and is listed until then', async () => {
      const first = shift(day, -3);
      await ok(close({ day: first }));
      assert.deepEqual((await look()).notClosed, [shift(day, -2), shift(day, -1)]);
      await ok(close({ day: shift(day, -2) }));
      assert.deepEqual((await look()).notClosed, [shift(day, -1)]);
    });

    test('changing when the day starts neither loses nor repeats money next to a closed day', async () => {
      await easypaisa('TRX-1');
      await ok(closeAnyway());
      await easypaisa('TRX-2');
      await ok(as(place.admin, 'PUT', '/api/settings', { businessDayStartHour: 5 }));
      assert.equal((await look()).stillMatches, true);
      assert.equal((await look(shift(day, 1))).figures.sales.received, 1000);
    });

    test('the owner is told by email, the closing is listed, and it can be printed', async () => {
      await easypaisa('TRX-1');
      const before = outbox.length;
      await ok(closeAnyway());
      for (let i = 0; i < 40 && outbox.length === before; i += 1) await new Promise((r) => setTimeout(r, 50));
      assert.deepEqual(outbox.slice(before).map((m) => m.to), [place.admin.email]);
      const { closings } = await ok(as(manager, 'GET', '/api/finance/closings'));
      assert.deepEqual(closings.map((c) => [c.day, c.net, c.difference]), [[day, 1000, 0]]);
      for (const format of ['pdf', 'excel']) assert.equal(await status(as(manager, 'GET', `/api/finance/closings/${day}/export/${format}`)), 200);
      assert.equal(await status(as(manager, 'GET', `/api/finance/closings/${shift(day, 5)}/export/pdf`)), 404);
      const log = await ok(as(place.admin, 'GET', '/api/audit?area=day'));
      assert.deepEqual(log.entries.map((e) => e.action), ['day.closed']);
    });
  });

  describe('A bill paid in two ways', () => {
    const split = (cash, transfer, reference) => sale({ parts: [{ method: 'cash', amount: cash, tendered: cash }, { method: 'EasyPaisa', amount: transfer, reference, received: true }] });

    test('a planted Rs 500 error is found while closing, in the drawer and in the wallet', async () => {
      await ok(openShift());
      await finish(await split(400, 600, 'SPLIT-1'));
      await finish(await split(700, 300, 'SPLIT-2'));
      const { _id, difference } = await ok(count(1000 + 1100 - 500)); // Rs 500 taken from the drawer
      assert.equal(difference, -500);
      assert.equal(await status(match({ moneyIn: 900 - 500 })), 400, 'the statement shows Rs 500 less');
      assert.equal((await ok(match({ moneyIn: 400, reason: 'Not on the statement' }))).difference, -500);
      const { checks } = await look();
      assert.deepEqual(checks.map((c) => [c.key, c.amount, c.mustFix]).sort(), [['account_differences', -500, true], ['shift_differences', -500, true]]);
      assert.equal(await status(closeAnyway()), 409);
      await ok(as(cashier, 'POST', `/api/shifts/${_id}/reason`, { reason: 'Cannot explain it' }));
      assert.equal(await status(closeAnyway()), 409, 'a reason alone is not enough');
    });

    test('a locked day keeps its figures when a split bill is refunded later', async () => {
      await ok(openShift());
      const order = await split(400, 600, 'SPLIT-1');
      await ok(count(1400));
      const closed = await ok(closeAnyway());
      const { shift: { _id: shiftId } } = { shift: await ok(openShift(cashier, 500)) };
      const paid = await mongoose.model('Payment').find({ order: order._id }).sort({ _id: 1 }).lean();
      await ok(as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', parts: [
        { paymentId: paid[0]._id, amount: 400, method: 'cash', shiftId }, { paymentId: paid[1]._id, amount: 600, method: 'transfer' },
      ] }));
      const locked = await look();
      assert.deepEqual([locked.closing.figures.sales, locked.stillMatches], [closed.figures.sales, true]);
      const tomorrow = (await look(shift(day, 1))).figures;
      assert.deepEqual([tomorrow.sales.net, tomorrow.accounts.map((a) => [a.account, a.refunds])], [-1000, [['cash', 400], ['EasyPaisa', 600]]]);
    });
  });

  test('ten days with split payments, refunds, failed deliveries, expenses and tax balance to the rupee', async () => {
    await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 16 }));
    const DayClose = require('../models/DayClose');
    let total = 0; let refunds = 0; let expenses = 0;
    // Each round is a real day's work, then moved ten, nine, ... days back.
    for (let back = 10; back >= 1; back -= 1) {
      const d = shift(day, -back);
      const since = new Date();
      await ok(openShift());
      await sale({ method: 'cash', tendered: 1160 });
      const paid = await easypaisa(`TRX-${back}`);
      await ok(refund(paid, { amount: 33.33 * back }));
      await ok(spend({ paidFrom: 'drawer', amount: 10 * back + 0.5 }, cashier));
      // One bill in two ways, and a part of each way given back.
      const both = await sale({ parts: [{ method: 'cash', amount: 460.25, tendered: 500 }, { method: 'EasyPaisa', amount: 699.75, reference: `BOTH-${back}`, received: true }] });
      const [till, wallet] = await mongoose.model('Payment').find({ order: both._id }).sort({ _id: 1 }).lean();
      const { shift: drawer } = await ok(as(cashier, 'GET', '/api/shifts/current'));
      await ok(as(manager, 'POST', `/api/payments/orders/${both._id}/refund`, { reason: 'Cold food', parts: [
        { paymentId: till._id, amount: 7.77 * back, method: 'cash', shiftId: drawer._id }, { paymentId: wallet._id, amount: 5.55 * back, method: 'transfer' },
      ].map((part) => ({ ...part, amount: Math.round(part.amount * 100) / 100 })) }));
      const failed = await place.order();
      await cook(place, failed._id);
      for (const step of ['claim', 'accept', 'pickup']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${failed._id}`));
      await ok(as(manager, 'POST', `/api/orders/${failed._id}/delivery-failed`, { reason: 'customer_refused' }));
      const good = await place.order();
      await cook(place, good._id);
      await deliver(place, good._id);
      const owed = (await ok(as(cashier, 'GET', `/api/delivery/riders/${place.rider.id}/cash`))).cashInHand;
      await ok(as(cashier, 'POST', `/api/delivery/riders/${place.rider.id}/settle`, { expectedCash: owed, receivedCash: owed }));
      const shut = await ok(count(Math.round((1000 + 1160 + 460.25 + owed - 10 * back - 0.5 - 7.77 * back) * 100) / 100));
      assert.deepEqual([shut.difference, shut.status], [0, 'closed']);
      const noon = new Date(`${d}T10:00:00Z`);
      const db = mongoose.connection;
      const moved = { $gte: since };
      await db.collection('payments').updateMany({ paidAt: moved }, { $set: { paidAt: noon } });
      await db.collection('payments').updateMany({ 'refunds.at': moved }, { $set: { 'refunds.$[r].at': noon } }, { arrayFilters: [{ 'r.at': moved }] });
      await db.collection('expenses').updateMany({ date: moved }, { $set: { date: noon } });
      await db.collection('cashshifts').updateMany({ openedAt: moved }, { $set: { openedAt: noon } });
      await db.collection('orders').updateMany({ createdAt: moved }, { $set: { createdAt: noon } });
      const closed = await ok(closeAnyway(manager, d));
      const { figures } = closed;
      const sum = (key) => Math.round(figures.accounts.reduce((s, a) => s + a[key], 0) * 100) / 100;
      assert.equal(sum('received'), figures.sales.received);
      assert.equal(sum('refunds'), figures.sales.refunds);
      assert.equal(figures.cash.difference, 0);
      assert.deepEqual([figures.sales.payments, figures.sales.received], [5, 1160 * 3 + owed]);
      const statement = figures.accounts.find((a) => a.account === 'EasyPaisa');
      assert.deepEqual([statement.received, statement.refunds], [1160 + 699.75, Math.round((33.33 + 5.55) * back * 100) / 100]);
      total += figures.sales.net; refunds += figures.sales.refunds; expenses += figures.expenses.total;
    }
    const range = `startDate=${shift(day, -10)}&endDate=${day}`;
    const report = await ok(as(place.admin, 'GET', `/api/reports/finance?${range}`));
    const same = (a, b, name) => assert.equal(Math.round(a * 100), Math.round(b * 100), name);
    same(report.totalIncome, total, 'sales');
    same(report.refunds, refunds, 'refunds');
    same(report.totalExpenses, expenses, 'expenses');
    assert.equal((await DayClose.countDocuments()), 10);
    for (let back = 10; back >= 1; back -= 1) assert.equal((await look(shift(day, -back))).stillMatches, true);
  });
});
