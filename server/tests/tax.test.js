// Tax the owner sets: a rate for each way to pay, from a chosen day. The rates
// in these tests are made up; the app has none of its own.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, person, request, mongoose } = require('./helpers/restaurant');
const { leftToPay, shareParts } = require('../services/billRules');

const RATES = { cash: 20, EasyPaisa: 10, JazzCash: 10, Bank: 5 };
const total = (list, key) => Math.round(list.reduce((sum, x) => sum + x[key], 0) * 100) / 100;

describe('Tax on a bill', () => {
  const order = (itemsPrice = 1000, taxRates = RATES, shippingPrice = 0) => ({ itemsPrice, shippingPrice, taxRates });

  test('the total depends on how it is paid', () => {
    assert.deepEqual(['cash', 'EasyPaisa', 'Bank'].map((m) => leftToPay(order(), m).amount), [1200, 1100, 1050]);
    assert.deepEqual(leftToPay(order(1000, RATES, 100), 'cash'), { amount: 1300, tax: 200 }, 'delivery is not taxed');
  });

  test('half cash, half wallet: each part carries its own tax', () => {
    assert.deepEqual(shareParts(order(), [{ method: 'cash', amount: 600 }, { method: 'EasyPaisa' }]), [{ amount: 600, tax: 100 }, { amount: 550, tax: 50 }]);
  });

  test('the parts always cover the bill to the paisa', () => {
    for (const items of [1, 99, 333, 1001, 7777]) {
      for (const first of [0.5, 0.33, 0.71]) {
        const o = order(items);
        const cash = Math.round(leftToPay(o, 'cash').amount * first * 100) / 100;
        const parts = shareParts(o, [{ method: 'cash', amount: cash }, { method: 'Bank' }]);
        assert.equal(Math.round((total(parts, 'amount') - total(parts, 'tax')) * 100) / 100, items, `${items} ${first}`);
      }
    }
  });

  test('parts that do not make up the bill are refused', () => {
    for (const parts of [[{ method: 'cash', amount: 1200 }, { method: 'Bank' }], [{ method: 'cash', amount: 600 }, { method: 'EasyPaisa', amount: 500 }]]) assert.throws(() => shareParts(order(), parts), /Rs/);
  });
});

describe('Tax settings', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let today;
  const day = (days) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    today = (await ok(request('GET', '/api/settings'))).businessDate;
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223', bankAccount: '123', bankName: 'B' }));
  });
  const set = (body, who = place.admin) => as(who, 'POST', '/api/settings/taxes', body);
  const start = () => ok(set({ from: today, rates: RATES }));
  const sell = (fields) => as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', ...fields });
  const pay = (id, body) => as(cashier, 'POST', `/api/pos/orders/${id}/pay`, body);
  const shift = () => ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));

  test('there is no tax until the owner enters a rate, and it is marked as undecided', async () => {
    assert.equal((await ok(sell())).order.taxPrice, 0);
    const undecided = async () => (await ok(as(place.admin, 'GET', '/api/settings/unconfirmed'))).unconfirmed.includes('taxRatePercent');
    assert.equal(await undecided(), true);
    await start();
    assert.equal(await undecided(), false);
  });

  test('a rate starts on its day, not before; orders already placed keep theirs', async () => {
    await ok(set({ from: day(1), rates: { cash: 30, EasyPaisa: 30, JazzCash: 30, Bank: 30 }, note: 'New budget' }));
    const { order } = await ok(sell());
    assert.equal(order.taxPrice, 0);
    await start();
    assert.equal((await ok(sell())).order.taxPrice, 200);
    await shift();
    assert.equal((await ok(pay(order._id, { method: 'cash' }))).order.totalPrice, 1000);
    const { rates, current } = await ok(as(place.admin, 'GET', '/api/settings/taxes'));
    assert.deepEqual([rates.map((r) => r.from), current.cash], [[day(1), today], 20]);
    await ok(as(place.admin, 'DELETE', `/api/settings/taxes/${rates[0]._id}`));
    assert.equal(await status(as(place.admin, 'DELETE', `/api/settings/taxes/${rates[1]._id}`)), 409, 'already used');
  });

  test('only the owner sets tax, with sensible figures, and it is recorded', async () => {
    assert.equal(await status(set({ from: today, rates: RATES }, manager)), 403);
    for (const wrong of [{ rates: RATES }, { from: day(-1), rates: RATES }, { from: today }, { from: today, rates: { cash: 5 } }, { from: today, rates: { ...RATES, cash: 101 } }, { from: today, rates: { ...RATES, cash: '' } }]) {
      assert.equal(await status(set(wrong)), 400, JSON.stringify(wrong));
    }
    await start();
    assert.equal(await status(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 7 })), 409, 'one place decides');
    const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=settings'));
    assert.match(entries[0].summary, /cash 20%.*Bank 5%/);
  });

  test('the counter charges the rate of the way the guest pays', async () => {
    await start();
    await shift();
    const quote = await ok(as(cashier, 'POST', '/api/pos/quote', { orderItems: [{ product: String(place.dish._id), qty: 2 }] }));
    assert.deepEqual([quote.totalPrice, quote.totals.cash, quote.totals.EasyPaisa, quote.totals.Bank], [1200, 1200, 1100, 1050]);
    const { order } = await ok(sell({ payment: { method: 'EasyPaisa', reference: 'EP-2001', received: true } }));
    assert.deepEqual([order.isPaid, order.taxPrice, order.totalPrice, order.paidAmount], [true, 100, 1100, 1100]);
    const later = (await ok(sell())).order;
    assert.equal(later.totalPrice, 1200);
    const paid = (await ok(pay(later._id, { method: 'EasyPaisa', reference: 'EP-2002', received: true }))).order;
    assert.deepEqual([paid.isPaid, paid.totalPrice], [true, 1100]);
  });

  test('a half cash, half wallet bill is taxed correctly on each part', async () => {
    await start();
    await shift();
    const { order, payments } = await ok(sell({ payment: { parts: [{ method: 'cash', amount: 600 }, { method: 'EasyPaisa', amount: 550, reference: 'EP-3001', received: true }] } }));
    assert.deepEqual([order.isPaid, order.taxPrice, order.totalPrice, order.paidAmount], [true, 150, 1150, 1150]);
    assert.deepEqual(payments.map((p) => p.amount), [600, 550]);
    const { figures } = await ok(as(place.admin, 'GET', '/api/finance/days/today'));
    assert.deepEqual([figures.sales.received, figures.sales.tax, figures.sales.net], [1150, 150, 1000]);
  });

  test('a rejected part is paid in cash at the cash rate', async () => {
    await start();
    await shift();
    const { order } = await ok(sell({ payment: { parts: [{ method: 'cash', amount: 600 }, { method: 'EasyPaisa', amount: 550, reference: 'EP-4001' }] } }));
    assert.deepEqual([order.paymentStatus, order.totalPrice], ['pending', 1150]);
    await ok(as(manager, 'POST', `/api/payments/orders/${order._id}/reject`, { reason: 'Never arrived' }));
    assert.equal((await load(order._id)).totalPrice, 1200);
    const paid = (await ok(pay(order._id, { method: 'cash' }))).order;
    assert.deepEqual([paid.isPaid, paid.totalPrice, paid.taxPrice], [true, 1200, 200]);
  });

  test('an online order is charged by its method, and by cash when it changes to cash', async () => {
    await start();
    const order = await place.order({ qty: 2, orderType: 'pickup', paymentMethod: 'Bank', paymentReference: 'BK-5001' });
    assert.equal(order.totalPrice, 1050);
    await ok(as(manager, 'POST', `/api/payments/orders/${order._id}/switch-to-cash`));
    const now = await load(order._id);
    assert.deepEqual([now.totalPrice, now.taxPrice, now.paymentStatus], [1200, 200, 'unpaid']);
    assert.equal(await mongoose.connection.collection('payments').countDocuments({ live: true }), 0);
  });
});
