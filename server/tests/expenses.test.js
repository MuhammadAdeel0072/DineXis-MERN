// Phase 2 on a real MongoDB: expenses, where their money came from, and refunds.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, person, tally, mongoose } = require('./helpers/restaurant');

describe('Expenses and refunds', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
  });
  const openShift = (who = cashier, openingFloat = 1000) => as(who, 'POST', '/api/shifts', { openingFloat });
  const close = (countedCash, who = cashier) => as(who, 'POST', '/api/shifts/current/close', { countedCash });
  const spend = (fields = {}, who = cashier) => as(who, 'POST', '/api/expenses', {
    title: 'Milk', amount: 200, category: 'Ingredients', paidFrom: 'drawer', ...fields,
  });
  const cancel = (id, body = {}, who = manager) => as(who, 'POST', `/api/expenses/${id}/void`, { reason: 'Entered twice', ...body });
  const list = async (who = place.admin, query = '') => ok(as(who, 'GET', `/api/expenses${query}`));
  const businessDay = async () => (await ok(as(null, 'GET', '/api/settings'))).businessDate;
  const before = (day, days) => new Date(Date.parse(day) - days * 86400000).toISOString().slice(0, 10);

  describe('Recording', () => {
    test('an expense paid from the drawer lowers the cash expected in it', async () => {
      await ok(openShift());
      const expense = await ok(spend({ supplier: 'Corner shop', reference: 'B-12' }));
      assert.deepEqual([expense.amount, expense.category, expense.paidFrom, expense.supplier], [200, 'Ingredients', 'drawer', 'Corner shop']);
      const closed = await ok(close(800));
      assert.deepEqual([closed.expectedCash, closed.difference, closed.totals.paidOut], [800, 0, 200]);
    });

    test('drawer money needs an open shift, and nothing is half saved', async () => {
      assert.equal(await status(spend()), 409);
      assert.equal(await mongoose.connection.collection('expenses').countDocuments({}), 0);
    });

    test('a cashier spends only from their own drawer; other accounts are for managers', async () => {
      assert.equal(await status(spend({ paidFrom: 'Bank' })), 403);
      await ok(spend({ paidFrom: 'Bank' }, manager));
      await ok(spend({ paidFrom: 'other_cash' }, manager));
    });

    test('wrong input is refused, and no category is assumed', async () => {
      await ok(openShift());
      for (const bad of [{ amount: 0 }, { amount: '200' }, { title: ' ' }, { category: undefined }, { category: 'Bribes' }, { paidFrom: 'Wallet' }, { paidFrom: undefined }]) {
        assert.equal(await status(spend(bad)), 400, JSON.stringify(bad));
      }
    });

    test('a double tap records one expense', async () => {
      await ok(openShift());
      const all = await Promise.all([1, 2, 3].map(() => spend({ requestId: 'tap-1' })));
      assert.deepEqual(tally(all), { 200: 2, 201: 1 });
      assert.equal((await ok(close(800))).difference, 0);
    });

    test('a bill can be entered for an earlier day, but never for a later one or from a drawer', async () => {
      const day = await businessDay();
      await ok(openShift(manager));
      const saved = await ok(spend({ paidFrom: 'Bank', day: before(day, 3) }, manager));
      const report = (d) => ok(as(place.admin, 'GET', `/api/reports/finance?date=${d}`));
      assert.deepEqual([(await report(before(day, 3))).totalExpenses, (await report(day)).totalExpenses], [200, 0]);
      assert.equal(saved.day, before(day, 3));
      assert.equal(await status(spend({ paidFrom: 'Bank', day: before(day, -1) }, manager)), 400);
      assert.equal(await status(spend({ day: before(day, 1) }, manager)), 400);
    });
  });

  describe('Who sees what', () => {
    test('salaries are recorded and seen by the owner only', async () => {
      assert.equal(await status(spend({ category: 'Salary', paidFrom: 'Bank' }, manager)), 403);
      const pay = await ok(spend({ title: 'Cook, May', category: 'Salary', amount: 40000.25, paidFrom: 'Bank' }, place.admin));
      await ok(spend({ paidFrom: 'Bank' }, manager));
      assert.equal((await list()).total, 2);
      const seen = await list(manager);
      assert.deepEqual([seen.total, seen.sum], [1, 200]);
      assert.equal(await status(cancel(pay._id)), 404);
      const log = await ok(as(manager, 'GET', '/api/audit'));
      assert.equal(JSON.stringify(log).includes('40000.25'), false, 'nor in the activity log');
    });

    test('a cashier sees their own expenses, and other roles none', async () => {
      await ok(openShift());
      await ok(spend());
      await ok(spend({ paidFrom: 'Bank' }, manager));
      assert.equal((await list(cashier)).total, 1);
      for (const who of [place.chef, place.rider, place.customer]) assert.equal(await status(as(who, 'GET', '/api/expenses')), 403);
      assert.equal(await status(as(null, 'GET', '/api/expenses')), 401);
    });

    test('the list can be narrowed by day and category', async () => {
      const day = await businessDay();
      await ok(spend({ paidFrom: 'Bank', day: before(day, 5) }, manager));
      await ok(spend({ paidFrom: 'Bank', category: 'Rent', amount: 900 }, manager));
      assert.equal((await list(manager, `?startDate=${day}&endDate=${day}`)).sum, 900);
      assert.equal((await list(manager, '?category=Ingredients')).sum, 200);
    });
  });

  describe('Cancelling an expense', () => {
    test('it stays on record with the reason, stops counting, and the cash is back in the drawer', async () => {
      await ok(openShift());
      const expense = await ok(spend());
      assert.equal(await status(cancel(expense._id, {}, cashier)), 403);
      assert.equal(await status(cancel(expense._id, { reason: '' })), 400);
      const all = await Promise.all([1, 2, 3].map(() => cancel(expense._id)));
      assert.deepEqual(tally(all), { 200: 1, 409: 2 });
      const { expenses: [seen], sum } = await list();
      assert.deepEqual([seen.voidReason, sum], ['Entered twice', 0]);
      assert.equal((await ok(as(place.admin, 'GET', '/api/reports/finance'))).totalExpenses, 0);
      assert.equal((await ok(close(1000))).difference, 0);
    });

    test('after the drawer was counted, someone must say whether the cash came back', async () => {
      await ok(openShift());
      const expense = await ok(spend());
      const shut = await ok(close(800));
      assert.equal(await status(cancel(expense._id)), 400);
      assert.equal(await status(cancel(expense._id, { cashReturned: true })), 409, 'the manager has no open drawer');
      await ok(openShift(manager, 0));
      await ok(cancel(expense._id, { cashReturned: true }));
      assert.equal((await ok(close(200, manager))).difference, 0);
      const { shift } = await ok(as(place.admin, 'GET', `/api/shifts/${shut._id}`));
      assert.equal(shift.expectedCash, 800, 'the closed shift does not change');
    });
  });

  describe('Refunds', () => {
    const sale = async (payment = { method: 'cash', tendered: 1000 }) => (await ok(as(cashier, 'POST', '/api/pos/orders', {
      orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', payment,
    }))).order;
    const refund = (order, body, who = manager) => as(who, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'transfer', ...body });
    const paymentOf = (order) => mongoose.connection.collection('payments').findOne({ order: new mongoose.Types.ObjectId(order._id) });

    test('a double tap refunds once', async () => {
      const order = await sale({ method: 'EasyPaisa', reference: 'TRX-1', received: true });
      const all = await Promise.all([1, 2, 3].map(() => refund(order, { amount: 300, requestId: 'tap-1' })));
      assert.deepEqual(tally(all), { 200: 3 });
      assert.equal((await paymentOf(order)).refundedAmount, 300);
      await ok(refund(order, { amount: 300, requestId: 'tap-2' }));
      assert.equal((await paymentOf(order)).refundedAmount, 600);
    });

    test('parts in paisa add up to exactly the whole', async () => {
      const order = await sale({ method: 'EasyPaisa', reference: 'TRX-1', received: true });
      for (const amount of [333.33, 333.33, 333.34]) await ok(refund(order, { amount }));
      const payment = await paymentOf(order);
      assert.deepEqual([payment.refundedAmount, payment.status], [1000, 'refunded']);
    });

    test('the tax given back adds up to exactly the tax taken', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 16 }));
      const order = await sale({ method: 'EasyPaisa', reference: 'TRX-1', received: true }); // 1000 + 160
      for (const amount of [100, 77.77, 982.23]) await ok(refund(order, { amount }));
      const { refunds } = await paymentOf(order);
      assert.deepEqual(refunds.map((r) => r.tax), [13.79, 10.73, 135.48]);
      const sales = await ok(as(place.admin, 'GET', '/api/reports/sales'));
      assert.deepEqual([sales.totalSales, sales.tax], [0, 0]);
    });

    test('a transfer refund says which account it left', async () => {
      await ok(openShift());
      const cash = await sale();
      assert.equal(await status(refund(cash, { amount: 100 })), 400, 'cash was paid, so the account is not known');
      assert.equal(await status(refund(cash, { amount: 100, account: 'Paypal' })), 400);
      await ok(refund(cash, { amount: 100, account: 'EasyPaisa', reference: 'OUT-1' }));
      const [back] = (await paymentOf(cash)).refunds;
      assert.deepEqual([back.account, back.reference], ['EasyPaisa', 'OUT-1']);
      const transfer = await sale({ method: 'EasyPaisa', reference: 'TRX-1', received: true });
      await ok(refund(transfer, { amount: 100 }));
      assert.equal((await paymentOf(transfer)).refunds[0].account, 'EasyPaisa');
    });
  });
});
