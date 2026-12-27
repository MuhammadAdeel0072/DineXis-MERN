// Phase 2 on a real MongoDB: profit uses only figures the owner entered.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, person, mongoose } = require('./helpers/restaurant');

describe('Profit', { skip: real ? false : skipNote }, () => {
  let place; let manager;
  beforeEach(async () => {
    place = await open();
    manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
  });
  let next = 0;
  const sell = async (items = [{ product: String(place.dish._id), qty: 2 }]) => {
    next += 1;
    return (await ok(as(manager, 'POST', '/api/pos/orders', {
      orderItems: items, orderType: 'pickup', payment: { method: 'EasyPaisa', reference: `REF-${next}`, received: true },
    }))).order;
  };
  const cost = (amount, { product = place.dish._id, variantName, who = place.admin } = {}) => as(who, 'PUT', `/api/finance/dish-costs/${product}`, { cost: amount, variantName });
  const profit = (query = '') => ok(as(place.admin, 'GET', `/api/finance/profit${query}`));
  const spend = (category, amount) => ok(as(place.admin, 'POST', '/api/expenses', { title: category, amount, category, paidFrom: 'Bank' }));
  const refund = (order, amount) => ok(as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { amount, reason: 'Cold food', method: 'transfer' }));

  test('is sales without tax and refunds, less the expenses that were recorded', async () => {
    await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10 }));
    const order = await sell(); // 1000 + 100 tax
    await refund(order, 110);
    await spend('Rent', 300);
    await spend('Salary', 200);
    const { statement } = await profit();
    assert.deepEqual([statement.sales, statement.expenses, statement.result], [900, 500, 400]);
    assert.deepEqual(statement.byCategory, { Rent: 300, Salary: 200 });
    assert.deepEqual(statement.missing, ['Ingredients', 'Utilities'], 'usual costs nobody entered');
  });

  test('a dish without a cost is reported as unknown, not as free', async () => {
    const naan = await place.product({ name: 'Naan', price: 50 });
    await ok(cost(300));
    await sell([{ product: String(place.dish._id), qty: 1 }, { product: String(naan._id), qty: 4 }]);
    const { dishes } = await profit();
    const row = (name) => dishes.rows.find((r) => r.name === name);
    assert.deepEqual([row('Karahi').sales, row('Karahi').cost, row('Karahi').margin], [500, 300, 200]);
    assert.deepEqual([row('Naan').sales, row('Naan').cost, row('Naan').margin], [200, null, null]);
    assert.deepEqual([dishes.costedSales, dishes.uncostedSales, dishes.cost, dishes.margin], [500, 200, 300, 200]);
  });

  test('a new cost applies from now on, not to what was already sold', async () => {
    await ok(cost(300));
    await sell();
    await ok(cost(400));
    await sell();
    assert.equal((await profit()).dishes.cost, 1400);
  });

  test('sizes have their own cost', async () => {
    const pizza = await place.product({ name: 'Pizza', hasVariants: true, variants: [{ name: 'Small', price: 600 }, { name: 'Large', price: 1000 }] });
    assert.equal(await status(cost(200, { product: pizza._id })), 400, 'which size?');
    assert.equal(await status(cost(200, { product: pizza._id, variantName: 'Huge' })), 400);
    await ok(cost(250, { product: pizza._id, variantName: 'Small' }));
    await sell([{ product: String(pizza._id), qty: 1, variantName: 'Small' }, { product: String(pizza._id), qty: 1, variantName: 'Large' }]);
    const { dishes } = await profit();
    assert.deepEqual([dishes.costedSales, dishes.uncostedSales, dishes.cost], [600, 1000, 250]);
  });

  test('a refund lowers the margin; a dish that was never cooked costs nothing', async () => {
    await ok(cost(300));
    const cooked = await sell();
    await cook(place, cooked._id);
    await refund(cooked, 250);
    assert.deepEqual(await profit().then(({ dishes: d }) => [d.costedSales, d.cost, d.margin]), [750, 600, 150]);
    const stopped = await sell();
    await ok(as(place.admin, 'POST', `/api/orders/${stopped._id}/cancel`, { reason: 'Guest left' }));
    await refund(stopped, 1000);
    assert.deepEqual(await profit().then(({ dishes: d }) => [d.costedSales, d.cost, d.margin]), [750, 600, 150]);
  });

  test('a cost can be removed again, and wrong ones are refused', async () => {
    for (const bad of [-1, 'cheap', undefined]) assert.equal(await status(cost(bad)), 400);
    await ok(cost(0)); // free is a decision, too
    await ok(cost(null));
    const { dishes } = await ok(as(place.admin, 'GET', '/api/finance/dish-costs'));
    assert.deepEqual(dishes.map((d) => [d.name, d.price, d.cost]), [['Karahi', 500, null]]);
    await sell();
    assert.equal((await profit()).dishes.uncostedSales, 1000);
  });

  test('costs are the owner\'s: nobody else can read or change them', async () => {
    await ok(cost(876.54));
    assert.equal(await status(cost(1, { who: manager })), 403);
    assert.equal(await status(as(manager, 'GET', '/api/finance/dish-costs')), 403);
    await sell();
    for (const [who, url] of [[null, '/api/products'], [manager, '/api/orders?page=1'], [manager, '/api/audit']]) {
      assert.equal(JSON.stringify(await ok(as(who, 'GET', url))).includes('876.54'), false, url);
    }
    assert.equal(await mongoose.connection.collection('dishcosts').countDocuments({}), 1);
  });
});
