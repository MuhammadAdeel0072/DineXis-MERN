// Phase 4 on a real MongoDB: suppliers, purchase orders and deliveries.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, person } = require('./helpers/restaurant');

describe('Purchasing', { skip: real ? false : skipNote }, () => {
  let place; let manager; let supplier; let rice; let oil;
  const post = (url, body, who = manager) => as(who, 'POST', url, body);
  const get = (url, who = manager) => ok(as(who, 'GET', url));
  beforeEach(async () => {
    place = await open(); manager = await person('manager');
    supplier = await ok(post('/api/suppliers', { name: 'Akbar Traders', phone: '0300-1234567' }));
    rice = await ok(post('/api/stock/ingredients', { name: 'Rice', unit: 'g' }));
    oil = await ok(post('/api/stock/ingredients', { name: 'Oil', unit: 'ml' }));
  });
  const row = async (name) => (await get('/api/stock/ingredients')).ingredients.find((i) => i.name === name);
  const line = (ingredient, quantity, total) => ({ ingredient: ingredient._id, quantity, total });
  const buy = (lines, extra = {}, who = manager) => post('/api/purchases', { supplier: supplier._id, lines, ...extra }, who);
  const order = (lines, extra = {}) => ok(post('/api/purchases/orders', { supplier: supplier._id, lines, ...extra }));
  const orderNow = async (id) => (await get('/api/purchases/orders')).orders.find((o) => o._id === id);
  const owed = async () => (await get('/api/suppliers')).suppliers[0].owed;
  const pay = (body, who = manager) => post(`/api/suppliers/${supplier._id}/payments`, { paidFrom: 'Bank', ...body }, who);

  test('a delivery adds stock at its real price; the cost is the weighted average', async () => {
    await ok(buy([line(rice, 10000, 3000)], { billNumber: '77' }));
    await ok(buy([line(rice, 10000, 4000)]));
    const now = await row('Rice');
    assert.deepEqual([now.quantity, now.averageCost, now.value], [20000, 0.35, 7000]);
    assert.deepEqual([now.lastPrice, now.lastSupplier], [0.4, 'Akbar Traders']);
    const { prices } = await get(`/api/stock/ingredients/${rice._id}`);
    assert.deepEqual(prices.map((p) => [p.price, p.supplier]), [[0.4, 'Akbar Traders'], [0.3, 'Akbar Traders']]);
  });

  test('after a shortage the new price counts, not an average with stock that was not there', async () => {
    await ok(buy([line(rice, 1000, 300)]));
    await ok(as(manager, 'PUT', `/api/stock/recipes/${place.dish._id}`, { parts: [{ lines: [{ ingredient: rice._id, quantity: 1500 }] }] }));
    await place.order();
    await ok(buy([line(rice, 1000, 500)]));
    assert.deepEqual([(await row('Rice')).quantity, (await row('Rice')).averageCost], [500, 0.5]);
  });

  test('a delivery sent twice is recorded once', async () => {
    const all = await Promise.all([1, 2, 3].map(() => ok(buy([line(rice, 1000, 300)], { requestId: 'tap' }))));
    assert.equal(new Set(all.map((p) => p._id)).size, 1);
    assert.equal((await row('Rice')).quantity, 1000);
    assert.equal(await owed(), 300);
  });

  test('what is owed grows with deliveries and falls with payments, which are normal expenses', async () => {
    await ok(buy([line(rice, 1000, 300), line(oil, 1000, 500)]));
    assert.equal(await owed(), 800);
    await Promise.all([1, 2].map(() => ok(pay({ amount: 500, reference: 'T-1', requestId: 'p1' }))));
    assert.equal(await owed(), 300);
    const { expenses } = await get('/api/expenses');
    assert.deepEqual(expenses.map((e) => [e.category, e.amount, e.supplier, e.paidFrom]), [['Ingredients', 500, 'Akbar Traders', 'Bank']]);
    const { statement } = await ok(as(place.admin, 'GET', '/api/finance/profit'));
    assert.deepEqual([statement.expenses, statement.owedToSuppliers], [500, 300]);
    await ok(post(`/api/expenses/${expenses[0]._id}/void`, { reason: 'Transfer failed' }));
    assert.equal(await owed(), 800);
  });

  test('cash for a supplier comes out of the payer\'s own drawer', async () => {
    await ok(buy([line(rice, 1000, 300)]));
    assert.equal(await status(pay({ amount: 300, paidFrom: 'drawer' })), 409, 'no open shift');
    await ok(post('/api/shifts', { openingFloat: 1000 }));
    await ok(pay({ amount: 300, paidFrom: 'drawer' }));
    assert.equal(await owed(), 0);
    assert.equal(await status(pay({ amount: 0 })), 400);
  });

  test('money owed from before can be entered', async () => {
    await ok(as(manager, 'PUT', `/api/suppliers/${supplier._id}`, { owedBefore: 1200 }));
    assert.equal(await owed(), 1200);
    assert.equal(await status(as(manager, 'PUT', `/api/suppliers/${supplier._id}`, { owedBefore: 'much' })), 400);
    assert.equal(await status(post('/api/suppliers', { name: 'akbar  traders' })), 409);
  });

  test('an order changes no stock; it is delivered in parts, by the weight that came', async () => {
    const { _id, number, status: first } = await order([{ ingredient: rice._id, quantity: 10000 }, { ingredient: oil._id, quantity: 5000 }], { note: 'Before noon' });
    assert.deepEqual([number, first, (await row('Rice')).quantity], ['PO-0001', 'ordered', 0]);
    await ok(buy([line(rice, 9800, 2940)], { order: _id }));
    let now = await orderNow(_id);
    assert.deepEqual([now.status, now.lines.map((l) => l.received)], ['part_received', [9800, 0]]);
    await ok(buy([line(oil, 5000, 2500)], { order: _id, complete: true }));
    now = await orderNow(_id);
    assert.equal(now.status, 'received');
    assert.equal((await row('Rice')).quantity, 9800);
    assert.equal(await status(buy([line(oil, 1, 1)], { order: _id })), 409, 'already finished');
  });

  test('an order is complete by itself once everything came', async () => {
    const { _id } = await order([{ ingredient: rice._id, quantity: 1000 }]);
    await ok(buy([line(rice, 1000, 300)], { order: _id }));
    assert.equal((await orderNow(_id)).status, 'received');
  });

  test('an order can be cancelled until something came; then the rest can be closed', async () => {
    const one = await order([{ ingredient: rice._id, quantity: 1000 }]);
    const end = (id, reason) => as(manager, 'POST', `/api/purchases/orders/${id}/end`, { reason });
    assert.equal(await status(end(one._id)), 400);
    assert.equal((await ok(end(one._id, 'Too expensive'))).status, 'cancelled');
    assert.equal(await status(buy([line(rice, 1, 1)], { order: one._id })), 409);
    const two = await order([{ ingredient: rice._id, quantity: 1000 }]);
    await ok(buy([line(rice, 400, 100)], { order: two._id }));
    assert.equal((await ok(end(two._id, 'The rest is sold out'))).status, 'received');
  });

  test('a wrong delivery is cancelled: stock, cost, debt and order go back', async () => {
    await ok(buy([line(rice, 1000, 300)]));
    const { _id: orderId } = await order([{ ingredient: rice._id, quantity: 1000 }]);
    const wrong = await ok(buy([line(rice, 1000, 900)], { order: orderId }));
    const cancel = (reason) => post(`/api/purchases/${wrong._id}/cancel`, { reason });
    assert.equal(await status(cancel()), 400);
    const both = await Promise.all([cancel('Typed twice'), cancel('Typed twice')]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    const now = await row('Rice');
    assert.deepEqual([now.quantity, now.averageCost, now.lastPrice], [1000, 0.3, 0.3]);
    assert.equal(await owed(), 300);
    assert.equal((await orderNow(orderId)).status, 'ordered');
  });

  test('wrong entries are refused and nothing is half saved', async () => {
    for (const lines of [[], [line(rice, 0, 5)], [line(rice, 5)], [line(rice, 5, -1)], [line(rice, 5, 5), line(rice, 5, 5)], [line(rice, 5, 5), { ingredient: supplier._id, quantity: 1, total: 1 }]]) {
      assert.ok([400, 404].includes(await status(buy(lines))), JSON.stringify(lines));
    }
    assert.equal((await row('Rice')).quantity, 0);
    assert.equal(await owed(), 0);
  });

  test('purchasing is for managers', async () => {
    const cashier = await person('cashier');
    for (const who of [cashier, place.chef, place.customer]) {
      assert.equal(await status(as(who, 'GET', '/api/suppliers')), 403);
      assert.equal(await status(buy([line(rice, 1, 1)], {}, who)), 403);
      assert.equal(await status(pay({ amount: 1 }, who)), 403);
    }
  });

  test('the activity log names who ordered, received and cancelled', async () => {
    const bought = await ok(buy([line(rice, 1000, 300)]));
    await ok(post(`/api/purchases/${bought._id}/cancel`, { reason: 'Wrong shop' }));
    const { entries } = await get('/api/audit?area=purchase');
    assert.deepEqual(entries.map((e) => e.action), ['purchase.cancelled', 'purchase.received', 'purchase.supplier']);
  });
});
