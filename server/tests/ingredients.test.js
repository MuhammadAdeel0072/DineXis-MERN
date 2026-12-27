// Phase 4 on a real MongoDB: ingredients, recipes, waste and counts.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, person, mongoose } = require('./helpers/restaurant');

describe('Ingredients', { skip: real ? false : skipNote }, () => {
  let place; let manager;
  beforeEach(async () => { place = await open(); manager = await person('manager'); });
  const add = (name, fields = {}, who = manager) => ok(as(who, 'POST', '/api/stock/ingredients', { name, unit: 'g', ...fields }));
  const list = async (who = manager) => (await ok(as(who, 'GET', '/api/stock/ingredients'))).ingredients;
  const one = async (name, who) => (await list(who)).find((i) => i.name === name);
  const left = async (name) => (await one(name)).quantity;
  const recipe = (parts, dish = place.dish, who = manager) => as(who, 'PUT', `/api/stock/recipes/${dish._id}`, { parts });
  const plain = (...lines) => [{ lines: lines.map(([ingredient, quantity]) => ({ ingredient: ingredient._id, quantity })) }];
  const waste = (body, who = manager) => as(who, 'POST', '/api/stock/waste', body);
  const count = (lines, who = manager, extra = {}) => as(who, 'POST', '/api/stock/counts', { lines: lines.map(([i, quantity]) => ({ ingredient: i._id, quantity })), ...extra });
  const movements = async (i) => (await ok(as(manager, 'GET', `/api/stock/movements?ingredient=${i._id}&limit=100`))).movements;
  const assertAddsUp = async (i) => {
    const sum = (await movements(i)).reduce((total, m) => total + m.change, 0);
    assert.equal(Math.round(sum * 1000) / 1000, await left(i.name));
  };
  const cancel = (id) => ok(as(place.admin, 'POST', `/api/orders/${id}/cancel`, { reason: 'Customer called' }));

  test('an ingredient has a unit, a first amount and a name of its own', async () => {
    await add('Chicken', { quantity: 5000, cost: 4000, lowAt: 1000 });
    const row = await one('Chicken');
    assert.deepEqual([row.unit, row.quantity, row.averageCost, row.value, row.isLow], ['g', 5000, 0.8, 4000, false]);
    assert.equal(await status(as(manager, 'POST', '/api/stock/ingredients', { name: ' chicken ', unit: 'g' })), 409);
    for (const bad of [{ name: 'x', unit: 'cup' }, { name: '', unit: 'g' }, { name: 'Oil', unit: 'ml', quantity: -1 }, { name: 'Oil', unit: 'ml', lowAt: 'few' }]) {
      assert.equal(await status(as(manager, 'POST', '/api/stock/ingredients', bad)), 400, JSON.stringify(bad));
    }
  });

  test('an amount whose cost nobody knows has no value, rather than zero', async () => {
    await add('Flour', { quantity: 1000 });
    const row = await one('Flour');
    assert.deepEqual([row.averageCost, row.value], [null, null]);
  });

  test('a sent dish takes its recipe; an order cancelled before cooking puts it back', async () => {
    const chicken = await add('Chicken', { quantity: 5000 });
    const oil = await add('Oil', { unit: 'ml', quantity: 2000 });
    await ok(recipe(plain([chicken, 250], [oil, 0.5])));
    const { _id } = await place.order({ qty: 3 });
    assert.deepEqual([await left('Chicken'), await left('Oil')], [4250, 1998.5]);
    await cancel(_id);
    assert.deepEqual([await left('Chicken'), await left('Oil')], [5000, 2000]);
    await assertAddsUp(chicken);
  });

  test('cancelling after cooking began records the ingredients as wasted, once', async () => {
    const chicken = await add('Chicken', { quantity: 5000, cost: 5000 });
    await ok(recipe(plain([chicken, 250])));
    const { _id } = await place.order({ qty: 2 });
    await cook(place, _id);
    await cancel(_id);
    assert.equal(await left('Chicken'), 4500);
    const last = (await movements(chicken))[0];
    assert.deepEqual([last.type, last.quantity, last.change, last.cause], ['waste', 500, 0, 'Cancelled order']);
    const report = await ok(as(manager, 'GET', '/api/stock/report'));
    assert.deepEqual([report.wasteValue, report.byCause], [500, { 'Cancelled order': 500 }]);
    await assertAddsUp(chicken);
  });

  test('a changed recipe does not change what an earlier order gives back', async () => {
    const chicken = await add('Chicken', { quantity: 5000 });
    await ok(recipe(plain([chicken, 250])));
    const { _id } = await place.order();
    await ok(recipe(plain([chicken, 400])));
    await cancel(_id);
    assert.equal(await left('Chicken'), 5000);
  });

  test('sizes have their own recipe and a chosen extra adds its own', async () => {
    const cheese = await add('Cheese', { quantity: 5000 });
    const pizza = await place.product({
      name: 'Pizza', hasVariants: true, variants: [{ name: 'Small', price: 500 }, { name: 'Large', price: 900 }],
      variationGroups: [{ name: 'Extras', type: 'multiple', options: [{ name: 'More cheese', price: 100 }] }],
    });
    const lines = (quantity) => [{ ingredient: cheese._id, quantity }];
    await ok(recipe([{ size: 'Small', lines: lines(100) }, { size: 'Large', lines: lines(200) }, { group: 'Extras', option: 'More cheese', lines: lines(50) }], pizza));
    await place.order({ items: [
      { product: String(pizza._id), qty: 2, variantName: 'Large', selectedOptions: [{ groupName: 'Extras', optionName: 'More cheese' }] },
      { product: String(pizza._id), qty: 1, variantName: 'Small' },
    ] });
    assert.equal(await left('Cheese'), 5000 - 500 - 100);
    assert.equal(await status(recipe([{ size: 'Huge', lines: lines(1) }], pizza)), 400);
    assert.equal(await status(recipe([{ group: 'Extras', option: 'Gold', lines: lines(1) }], pizza)), 400);
    assert.equal(await status(recipe([{ size: 'Small', lines: [...lines(1), ...lines(2)] }], pizza)), 400);
  });

  test('missing ingredients never stop an order: the shortage is shown', async () => {
    const chicken = await add('Chicken', { quantity: 100 });
    await ok(recipe(plain([chicken, 250])));
    await place.order();
    assert.equal(await left('Chicken'), -150);
  });

  test('twenty orders at once each take their part', async () => {
    const chicken = await add('Chicken', { quantity: 5000 });
    await ok(recipe(plain([chicken, 100])));
    await Promise.all(Array.from({ length: 20 }, () => place.order()));
    assert.equal(await left('Chicken'), 3000);
    await assertAddsUp(chicken);
  });

  test('dishes at a table take ingredients in every round, and split bills give back their own part', async () => {
    const chicken = await add('Chicken', { quantity: 5000 });
    await ok(recipe(plain([chicken, 100])));
    const table = await ok(as(manager, 'POST', '/api/tables', { number: '1', seats: 4 }));
    const send = (qty) => ok(as(manager, 'POST', `/api/tables/${table._id}/orders`, { orderItems: [{ product: place.dish._id, qty }] }));
    await send(2);
    const { order } = await send(3);
    assert.equal(await left('Chicken'), 4500);
    const { order: apart } = await ok(as(manager, 'POST', `/api/tables/bills/${order._id}/split`, { items: [{ itemId: order.orderItems[1]._id, qty: 2 }] }));
    await cancel(apart._id);
    assert.equal(await left('Chicken'), 4700);
    await cancel(order._id);
    assert.equal(await left('Chicken'), 5000);
  });

  test('the kitchen records waste with a cause; a repeated tap counts once', async () => {
    const milk = await add('Milk', { unit: 'ml', quantity: 3000, cost: 600 });
    const body = { ingredient: milk._id, quantity: 500, cause: 'Spoiled', requestId: 'tap-1' };
    await Promise.all([1, 2, 3].map(() => ok(waste(body, place.chef))));
    assert.equal(await left('Milk'), 2500);
    const report = await ok(as(manager, 'GET', '/api/stock/report'));
    assert.deepEqual([report.wasteValue, report.byCause], [100, { Spoiled: 100 }]);
    for (const bad of [{ quantity: 0 }, { cause: 'Magic' }, { quantity: 9999 }, { ingredient: 'x' }]) {
      assert.ok([400, 404, 409].includes(await status(waste({ ...body, requestId: 'n', ...bad }, place.chef))), JSON.stringify(bad));
    }
    assert.equal(await status(waste(body, place.rider)), 403);
  });

  test('a count corrects the amounts and ranks what is missing by its value', async () => {
    const meat = await add('Meat', { quantity: 10000, cost: 20000 });
    const salt = await add('Salt', { quantity: 5000, cost: 250 });
    const flour = await add('Flour', { quantity: 100 });
    await ok(recipe(plain([meat, 1000])));
    await place.order({ qty: 2 });
    const saved = await ok(count([[salt, 1000], [meat, 7500], [flour, 90]], manager, { note: 'Weekly' }));
    assert.deepEqual(saved.lines.map((l) => [l.name, l.expected, l.counted, l.difference, l.value]),
      [['Meat', 8000, 7500, -500, -1000], ['Salt', 5000, 1000, -4000, -200], ['Flour', 100, 90, -10, null]]);
    assert.equal(await left('Meat'), 7500);
    const meatRow = (await ok(as(manager, 'GET', '/api/stock/report'))).rows.find((r) => r.name === 'Meat');
    assert.deepEqual([meatRow.used, meatRow.difference, meatRow.differenceValue], [2000, -500, -1000]);
    assert.equal(await status(count([[meat, 1], [meat, 2]])), 400);
    assert.equal(await status(count([])), 400);
    assert.equal((await ok(as(manager, 'GET', '/api/stock/counts'))).counts.length, 1);
    await assertAddsUp(meat);
  });

  test('low stock is announced once, and again only after it was refilled', async () => {
    const chicken = await add('Chicken', { quantity: 1000, lowAt: 800 });
    await ok(recipe(plain([chicken, 100])));
    const alerts = () => mongoose.connection.collection('ingredients').findOne({ name: 'Chicken' }).then((i) => i.lowSince);
    assert.ok(!(await alerts()));
    await place.order({ qty: 2 });
    const since = await alerts();
    assert.ok(since);
    assert.equal((await one('Chicken')).isLow, true);
    await place.order();
    assert.deepEqual(await alerts(), since);
    await ok(count([[chicken, 5000]]));
    assert.ok(!(await alerts()));
  });

  test('an ingredient in a recipe cannot be put away; its unit never changes', async () => {
    const chicken = await add('Chicken', { quantity: 10 });
    await ok(recipe(plain([chicken, 5])));
    const edit = (body) => as(manager, 'PUT', `/api/stock/ingredients/${chicken._id}`, body);
    assert.equal(await status(edit({ inUse: false })), 409);
    await ok(edit({ name: 'Chicken breast', lowAt: 20, unit: 'ml' }));
    assert.deepEqual([(await one('Chicken breast')).unit, (await one('Chicken breast')).isLow], ['g', true]);
    await ok(as(place.admin, 'DELETE', `/api/products/${place.dish._id}`));
    await ok(edit({ inUse: false }));
  });

  test('a dish\'s cost comes from its recipe, unless the owner entered one', async () => {
    const chicken = await add('Chicken', { quantity: 5000, cost: 4000 });
    await ok(recipe(plain([chicken, 250])));
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
    const pay = () => ok(as(place.admin, 'POST', '/api/pos/orders', { orderType: 'pickup', orderItems: [{ product: String(place.dish._id), qty: 1 }], payment: { method: 'EasyPaisa', reference: `B-${Math.random()}`, received: true } }));
    const { order } = await pay();
    assert.equal(JSON.stringify(order).includes('foodCost'), false);
    const dishes = async () => (await ok(as(place.admin, 'GET', '/api/finance/profit'))).dishes;
    const first = await dishes();
    assert.deepEqual([first.cost, first.margin, first.uncostedSales], [200, 300, 0]);
    await ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${place.dish._id}`, { cost: 260 }));
    await pay();
    assert.equal((await dishes()).cost, 460);
    assert.equal((await ok(as(place.admin, 'GET', '/api/finance/dish-costs'))).dishes[0].recipeCost, 200);
  });

  test('a dish whose recipe has an ingredient without a price stays "not known"', async () => {
    const chicken = await add('Chicken', { quantity: 5000, cost: 4000 });
    const salt = await add('Salt', { quantity: 100 });
    await ok(recipe(plain([chicken, 250], [salt, 1])));
    assert.equal((await ok(as(place.admin, 'GET', '/api/finance/dish-costs'))).dishes[0].recipeCost, null);
  });

  test('the kitchen sees amounts but no prices, and only managers change recipes', async () => {
    const chicken = await add('Chicken', { quantity: 5000, cost: 4000 });
    const row = await one('Chicken', place.chef);
    assert.deepEqual([row.quantity, 'value' in row, 'averageCost' in row], [5000, false, false]);
    const counted = await ok(count([[chicken, 4000]], place.chef));
    assert.equal('value' in counted.lines[0], false);
    assert.equal(await status(recipe(plain([chicken, 1]), place.dish, place.chef)), 403);
    assert.equal(await status(as(place.chef, 'GET', '/api/stock/report')), 403);
    assert.equal(await status(as(place.customer, 'GET', '/api/stock/ingredients')), 403);
    const seen = await ok(as(manager, 'GET', '/api/stock/recipes'));
    assert.equal('cost' in seen.dishes[0].parts[0], false, 'dish costs are the owner\'s');
  });
});
