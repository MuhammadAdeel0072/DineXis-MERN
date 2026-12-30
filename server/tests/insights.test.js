// The Insights pages on a real MongoDB: the same rupees as the finance pages,
// the right earlier period, and nobody sees what is not theirs.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, employ, open, ok, status, person, mongoose } = require('./helpers/restaurant');

const DAY = 86400000;
const db = (name) => mongoose.model(name);

describe('Insights', { skip: real ? false : skipNote }, () => {
  let place; let manager; let today; let number;
  const get = (path, who = place.admin) => ok(as(who, 'GET', `/api/analytics/${path}`));
  /** A paid order some days ago, written as the app leaves it. */
  const sold = async ({ ago = 0, qty = 1, price = 500, tax = 0, at = new Date(Date.now() - ago * DAY - 1000), dish = place.dish, method = 'cash', refund, ...fields } = {}) => {
    const total = qty * price + tax;
    number += 1;
    const order = await db('Order').create({
      source: 'counter', orderType: 'pickup', orderNumber: `T-${number}`, paymentMethod: 'cod', status: 'DELIVERED', isPaid: true, paidAt: at, paidAmount: total, paidTax: tax,
      paymentStatus: 'verified', itemsPrice: qty * price, taxPrice: tax, totalPrice: total, orderItems: [{ name: dish.name, qty, image: '/k.jpg', price, product: dish._id }], ...fields,
    });
    await db('Order').collection.updateOne({ _id: order._id }, { $set: { createdAt: at } });
    await db('Payment').create({
      order: order._id, method, amount: total, tax, status: 'verified', live: true, paidAt: at,
      ...(refund && { refundedAmount: refund, refunds: [{ amount: refund, tax: 0, reason: 'Cold', method: 'cash', at: new Date() }] }),
    });
    return order;
  };
  const spent = (amount, category = 'Rent') => ok(as(place.admin, 'POST', '/api/expenses', { title: category, amount, category, paidFrom: 'other_cash', requestId: `${category}-${amount}` }));

  beforeEach(async () => {
    number = 0;
    place = await open();
    manager = await employ(await person('manager'), 'Manager');
    today = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
  });

  test('an empty restaurant gets empty pages, not errors', async () => {
    for (const page of ['overview', 'sales', 'menu', 'costs', 'service', 'guests', 'branches', 'bills']) {
      for (const period of ['today', '28d', '84d']) assert.equal(await status(as(place.admin, 'GET', `/api/analytics/${page}?period=${period}`)), 200, `${page} ${period}`);
    }
    const view = await get('overview');
    assert.deepEqual([view.sales.now, view.bills.now, view.averageBill.now, view.headline, view.insights], [0, 0, null, 'No bills were paid in this period.', []]);
  });

  test('sales, tax and refunds agree with Profit and Reports, on every page', async () => {
    await sold({ ago: 1, qty: 2, tax: 160 });
    await sold({ ago: 3, refund: 200, orderType: 'dine-in' });
    await sold({ ago: 40, price: 900 }); // in the period before
    await sold({ ago: 90 }); // the records go back further than both
    await spent(300);
    const view = await get('overview');
    const { statement } = await ok(as(place.admin, 'GET', `/api/finance/profit?startDate=${view.period.from}&endDate=${view.period.to}`));
    assert.deepEqual([view.sales, statement.sales], [{ now: 1300, before: 900 }, 1300]);
    assert.deepEqual([view.leftOver.now, statement.result, view.leftOver.before], [1000, 1000, null]);
    assert.deepEqual([view.bills, view.averageBill.now], [{ now: 2, before: 1 }, 650]);
    const total = (list, pick) => list.reduce((sum, x) => sum + (pick(x) || 0), 0);
    assert.deepEqual([total(view.chart.points, (p) => p.sales), total(view.chart.points, (p) => p.before)], [1300, 900]);
    assert.equal(total(view.channels, (c) => c.sales.now), 1300);
    const page = await get('sales');
    assert.deepEqual(page.sum, { received: 1660, tax: 160, refunds: 200, net: 1300 });
    const { bills } = await get('bills');
    assert.deepEqual([bills.length, total(bills, (b) => b.sales)], [2, 1300]);
    assert.deepEqual((await get('bills?channel=dine-in')).bills.map((b) => [b.sales, b.refunded]), [[300, 200]]);
    assert.equal(await status(as(place.admin, 'GET', '/api/analytics/bills?channel=x')), 400);
  });

  test('a running day is compared with as much of the earlier day', async () => {
    const now = Date.now();
    await sold({ at: new Date(now - 1000) });
    await sold({ at: new Date(now - 7 * DAY - 60000), price: 100 });
    await sold({ at: new Date(now - 7 * DAY + 600000), price: 700 }); // later that day: not reached yet
    const view = await get('overview?period=today');
    assert.equal(view.period.isLive, true);
    assert.deepEqual(view.sales, { now: 500, before: 100 });
    assert.deepEqual((await get(`overview?period=custom&from=${today}&to=${today}`)).sales, { now: 500, before: 100 });
  });

  test('an earlier period that the records do not cover is not compared', async () => {
    await sold({ ago: 1, qty: 40 });
    await sold({ ago: 30 }); // the first sale ever, inside the four weeks before
    const view = await get('overview');
    assert.deepEqual([view.period.previous, view.sales, view.headline], [null, { now: 20000, before: 0 }, 'You sold Rs. 20,000 on 1 bill.']);
    assert.ok(view.chart.points.every((p) => p.before === null));
    assert.equal((await get('overview?period=7d')).period.previous === null, false);
    await sold({ ago: 90 });
    assert.deepEqual((await get('overview')).sales, { now: 20000, before: 500 });
  });

  test('a manager sees sales and service, never costs, margins or profit', async () => {
    await sold({ ago: 1, qty: 40 });
    await spent(90000);
    await ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${place.dish._id}`, { cost: 600 }));
    const view = await get('overview', manager);
    assert.equal(view.sales.now, 20000);
    for (const key of ['leftOver', 'foodShare', 'missing']) assert.equal(key in view, false, key);
    assert.ok(!view.insights.some((i) => ['spent-more', 'below-cost', 'missing-costs', 'thin-margin', 'no-cost'].includes(i.id)));
    const text = JSON.stringify([view, await get('menu', manager), await get(`dishes/${place.dish._id}`, manager)]);
    for (const word of ['portionCost', 'portionMargin', '"margin"', '"cost"', 'ingredients', 'uncostedShare":0', 'averageMargin']) assert.ok(!text.includes(word), word);
    for (const page of ['costs', 'branches']) assert.equal(await status(as(manager, 'GET', `/api/analytics/${page}`)), 403, page);
    for (const who of [place.chef, place.rider, place.customer]) assert.equal(await status(as(who, 'GET', '/api/analytics/overview')), 403);
    assert.equal(await status(as(null, 'GET', '/api/analytics/overview')), 401);
    assert.ok((await get('overview')).insights.some((i) => i.id === 'spent-more'));
  });

  test('a dish that costs more than it brings in is a critical warning', async () => {
    await ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${place.dish._id}`, { cost: 600 }));
    await db('DishCost').collection.updateMany({}, { $set: { from: new Date(Date.now() - 10 * DAY) } });
    await sold({ ago: 1, qty: 10 });
    const [first] = (await get('overview')).insights;
    assert.deepEqual([first.id, first.level, first.size], ['below-cost', 'critical', 1000]);
    const { dishes } = await get('menu');
    assert.deepEqual([dishes[0].portionCost, dishes[0].portionMargin, dishes[0].qty], [600, -100, 10]);
    const one = await get(`dishes/${place.dish._id}`);
    assert.deepEqual([one.cost, one.costFrom, one.chart.points.reduce((sum, p) => sum + (p.qty || 0), 0)], [600, 'owner', 10]);
    assert.equal(await status(as(place.admin, 'GET', '/api/analytics/dishes/nothing')), 404);
  });

  test('a dearer delivery is found, with what it cost extra', async () => {
    const oil = await ok(as(place.admin, 'POST', '/api/stock/ingredients', { name: 'Oil', unit: 'ml' }));
    const supplier = await db('Supplier').create({ name: 'Shop', key: 'shop' });
    const buy = async (total, ago) => {
      const p = await db('Purchase').create({ supplier: supplier._id, lines: [{ ingredient: oil._id || oil.ingredient?._id, name: 'Oil', unit: 'ml', quantity: 1000, total }], total });
      await db('Purchase').collection.updateOne({ _id: p._id }, { $set: { createdAt: new Date(Date.now() - ago * DAY) } });
    };
    await buy(500, 40); await buy(650, 2);
    const { stock } = await get('costs');
    assert.deepEqual([stock.prices[0].name, Math.round(stock.prices[0].rise * 100), stock.prices[0].extra], ['Oil', 30, 150]);
    assert.ok((await get('overview', manager)).insights.some((i) => i.id === 'price-rise'));
  });

  test('new and returning guests, and regulars who stopped coming', async () => {
    const user = place.customer.id;
    for (const ago of [40, 45, 50]) await sold({ ago, user, source: 'online' });
    let page = await get('guests');
    assert.deepEqual([page.lapsed.count, page.lapsed.people[0].orders, page.lapsed.spent], [1, 3, 1500]);
    await sold({ ago: 1, user, source: 'online' }); await sold({ ago: 1 });
    page = await get('guests');
    assert.deepEqual([page.lapsed.count, page.now.returning.guests, page.now.new.guests, page.now.billsWithoutAccount], [0, 1, 0, 1]);
  });

  test('kitchen times, late deliveries and why orders were cancelled', async () => {
    const at = (minutes) => new Date(Date.now() - 2 * DAY + minutes * 60000);
    for (const took of [10, 20, 60]) await sold({ ago: 2, preparationStartTime: at(0), readyAt: at(took) });
    await sold({ ago: 2, source: 'online', orderType: 'delivery', user: place.customer.id, shippingAddress: { phoneNumber: '1', address: 'x' }, estimatedDeliveryTime: at(30), deliveredAt: at(50) });
    await sold({ ago: 1, status: 'CANCELLED', cancelReason: 'Too slow' });
    const { now } = await get('service');
    assert.deepEqual([now.kitchen.median, now.kitchen.count, now.delivery.late, now.delivery.promised], [20, 3, 1, 1]);
    assert.deepEqual([now.cancelled, now.reasons[0].reason, now.reasons[0].value], [1, 'Too slow', 500]);
  });

  test('branches side by side for the owner; staff see their own only', async () => {
    const north = await ok(as(place.admin, 'POST', '/api/branches', { name: 'North' }));
    const up = await employ(await person('manager', 'northmanager'), 'Manager', { branch: north._id });
    await sold({ ago: 1 }); await sold({ ago: 1, price: 800, branch: north._id });
    const { rows } = await get('branches');
    assert.deepEqual(rows.map((r) => [r.branch.name, r.sales.now]), [['Main branch', 500], ['North', 800]]);
    assert.deepEqual([(await get('overview', up)).sales.now, (await get('overview', manager)).sales.now, (await get('overview')).sales.now], [800, 500, 1300]);
    assert.equal((await get('costs', { ...place.admin, branch: north._id })).stock, null, 'the shelves belong to all branches');
    assert.equal((await get('branches', { ...place.admin, branch: north._id })).reason, 'one');
  });

  test('wrong periods are refused', async () => {
    for (const query of ['period=x', 'period=custom', 'period=custom&from=2026-02-01&to=2026-01-01', 'period=custom&from[]=1&to=2']) assert.equal(await status(as(place.admin, 'GET', `/api/analytics/overview?${query}`)), 400, query);
  });
});
