// Phase 9B: what must keep working when years of records have been collected.
// Totals count every record; lists hold a part. Measured with ops/load.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, request, as, open, ok, status, person, mongoose } = require('./helpers/restaurant');

describe('Years of records', { skip: real ? false : skipNote }, () => {
  let place; let manager;
  beforeEach(async () => { place = await open(); manager = await person('manager'); });
  const oid = (id) => new mongoose.Types.ObjectId(id);
  const put = (name, docs) => mongoose.model(name).collection.insertMany(docs);
  const orders = (count, fields = () => ({})) => {
    const now = Date.now();
    return Array.from({ length: count }, (_, i) => ({
      _id: oid(), orderNumber: `G${i}`, requestKey: `g-${i}`, status: 'DELIVERED', totalPrice: 100.1, paymentMethod: 'cod', orderType: 'delivery', isPaid: true, paymentStatus: 'verified',
      orderItems: [{ _id: oid(), name: 'Karahi', product: place.dish._id, qty: 2, price: 50 }], chef: oid(place.chef.id), rider: oid(place.rider.id),
      createdAt: new Date(now - i * 60000), deliveredAt: new Date(now - i * 60000), updatedAt: new Date(now), ...fields(i),
    }));
  };

  test('a list without a page number holds the newest 500, and a page still knows the total', async () => {
    await put('Order', orders(520));
    const list = await ok(as(place.admin, 'GET', '/api/orders'));
    assert.deepEqual([list.length, list[0].orderNumber], [500, 'G0']);
    assert.equal((await ok(as(place.admin, 'GET', '/api/orders?page=2'))).total, 520);
  });

  test('the order list reads only the orders it shows, and its tabs count the open ones of the branch', async () => {
    const north = (await ok(as(place.admin, 'POST', '/api/branches', { name: 'North', address: '1 Hill Road', phone: '0421234567' })))._id;
    await put('Order', orders(300, (i) => ({ ...(i % 3 === 0 && { branch: oid(north) }), ...(i < 30 && { status: 'RECEIVED' }) })));
    const list = async (branch) => ok(as({ ...place.admin, branch }, 'GET', '/api/orders?page=1&limit=20'));
    const [all, one] = [await list(), await list(String(north))];
    assert.deepEqual([all.total, all.counts.new, one.total, one.counts.new], [300, 30, 100, 10]);
    const Order = mongoose.model('Order');
    for (const filter of [{}, { branch: null }, { branch: oid(north) }]) {
      const { executionStats } = await Order.collection.find(filter).sort({ createdAt: -1, _id: -1 }).limit(20).explain('executionStats');
      assert.ok(executionStats.totalDocsExamined <= 20, `${JSON.stringify(filter)} read ${executionStats.totalDocsExamined} orders`);
    }
  });

  test('the rider gets what the app shows, not who did what', async () => {
    await put('Order', orders(1, () => ({ status: 'PICKED_UP', deliveredAt: undefined, statusHistory: [{ _id: oid(), status: 'PICKED_UP', timestamp: new Date(), by: oid(place.chef.id), role: 'chef', reason: 'private words' }] })));
    const [mine] = await ok(as(place.rider, 'GET', '/api/rider/my-orders'));
    assert.deepEqual(Object.keys(mine.statusHistory[0]).sort(), ['status', 'timestamp']);
    assert.equal(mine.requestKey, undefined);
    assert.deepEqual([mine.orderItems[0].name, mine.orderItems[0].qty, mine.totalPrice, mine.status], ['Karahi', 2, 100.1, 'PICKED_UP']);
  });

  test('a changed price is on the menu at once, though the menu is kept ready', async () => {
    const price = async () => (await ok(request('GET', '/api/products'))).find((dish) => dish._id === String(place.dish._id)).price;
    const before = await price(); await price(); await price();
    await ok(as(place.admin, 'PUT', `/api/products/${place.dish._id}`, { price: before + 50 }));
    assert.equal(await price(), before + 50);
  });

  test('my orders without a page are the last hundred, not all of them', async () => {
    const user = oid(place.customer.id || place.customer._id);
    await put('Order', orders(130, () => ({ user })));
    const { orders: mine } = await ok(as(place.customer, 'GET', '/api/orders/myorders'));
    assert.equal(mine.length, 100);
    assert.ok(mine.every((order, i) => !i || order.createdAt <= mine[i - 1].createdAt), 'newest first');
    assert.equal((await ok(as(place.customer, 'GET', '/api/orders/myorders?page=2&limit=100'))).orders.length, 30, 'the older ones are on the next page');
  });

  test('reports show the newest orders and count them all', async () => {
    await put('Order', orders(520, (i) => (i < 10 ? { status: 'CANCELLED', isPaid: false } : {})));
    const sales = await ok(as(place.admin, 'GET', '/api/reports/sales'));
    assert.deepEqual([sales.orders.length, sales.orderCount, sales.orders[0].orderNumber], [500, 520, 'G0']);
    const daily = await ok(as(place.admin, 'GET', '/api/reports/daily-closing'));
    assert.deepEqual([daily.orders.length, daily.totalOrders, daily.orders[0].number], [500, 520, 'G0']);
    const [dish] = await ok(as(place.admin, 'GET', '/api/reports/inventory'));
    assert.equal(dish.used, 1020, 'cancelled orders are not counted');
    const staff = await ok(as(place.admin, 'GET', '/api/reports/staff'));
    assert.deepEqual(staff.map((s) => [s.role, s.ordersCount, s.totalValue]).sort(), [['chef', 510, 51051], ['rider', 510, 51051]]);
  });

  test('a file that would be too large asks for a shorter period', async () => {
    await put('Order', orders(20001).map(({ _id, orderNumber, requestKey, status: s, totalPrice, createdAt }) => ({ _id, orderNumber, requestKey, status: s, totalPrice, createdAt })));
    const res = await as(place.admin, 'GET', '/api/reports/export/sales/excel');
    assert.equal(res.status, 400);
    assert.match(res.body.message, /20001 orders\. Choose a shorter/);
  });

  test('a rider sees all open work and the last 50 deliveries, only their own', async () => {
    const other = await person('rider', 'other');
    await put('Order', [
      ...orders(60),
      ...orders(3, (i) => ({ orderNumber: `OPEN${i}`, requestKey: `open-${i}`, status: 'PICKED_UP', deliveredAt: undefined, createdAt: new Date(Date.now() - 400 * 864e5) })),
      ...orders(2, (i) => ({ orderNumber: `OTHER${i}`, requestKey: `other-${i}`, rider: oid(other.id) })),
    ]);
    const mine = await ok(as(place.rider, 'GET', '/api/rider/my-orders'));
    const done = mine.filter((o) => o.status === 'DELIVERED').map((o) => o.orderNumber);
    assert.deepEqual([done.length, done[0], done.at(-1)], [50, 'G0', 'G49']);
    assert.equal(mine.filter((o) => o.orderNumber.startsWith('OPEN')).length, 3, 'however old');
    assert.equal(mine.length, 53);
  });

  test('sales added up by the database are the sum of the payments, with refunds on their own day', async () => {
    const day = 864e5; const now = Date.now(); const at = (back) => new Date(now - back * day);
    const pay = (method, amount, tax, paidAt, refunds = [], state = 'verified') => ({ _id: oid(), order: oid(), method, amount, tax, paidAt, refunds, status: state, live: true, part: 1, createdAt: paidAt });
    await put('Payment', [
      pay('cash', 116.16, 16.16, at(0)), pay('cash', 232.32, 32.32, at(0)), pay('EasyPaisa', 105.05, 5.05, at(0)),
      pay('cash', 116, 16, at(3), [{ _id: oid(), amount: 58, tax: 8, method: 'cash', at: at(0) }]), // paid earlier, given back today
      pay('EasyPaisa', 210, 10, at(0), [{ _id: oid(), amount: 210, at: at(0) }], 'refunded'), // its tax was not saved
      pay('cash', 999, 9, at(0), [], 'pending'), pay('cash', 999, 9, at(0), [], 'rejected'), // not money
    ]);
    const { salesFigures, moneyMoved, summarise } = require('../services/salesService');
    for (const range of [null, { start: at(1) }, { end: at(1) }, { start: at(4), end: at(2) }]) {
      const [quick, slow] = [await salesFigures(range), summarise(await moneyMoved(range))];
      assert.deepEqual(quick, slow, JSON.stringify(range));
    }
    const today = await salesFigures({ start: at(1) });
    assert.deepEqual([today.received, today.refunds, today.net, today.paidOrders], [663.53, 268, 350, 4]);
  });

  test('a report over too many payments is refused instead of stopping the server; totals still work', async () => {
    await put('Payment', Array.from({ length: 40001 }, () => ({ _id: oid(), order: oid(), method: 'cash', amount: 1, tax: 0, paidAt: new Date(), refunds: [], status: 'verified' })));
    const res = await as(place.admin, 'GET', '/api/finance/profit');
    assert.equal(res.status, 400);
    assert.match(res.body.message, /more than 40,000 payments\. Choose a shorter/);
    assert.equal((await ok(as(place.admin, 'GET', '/api/reports/finance'))).totalIncome, 40001);
  });

  test('the owner searches and pages through the accounts; secrets and patterns stay out', async () => {
    await put('User', Array.from({ length: 60 }, (_, i) => ({ _id: oid(), firstName: 'Guest', lastName: `No${i}`, email: `guest${i}@many.test`, phoneNumber: `0333${String(i).padStart(7, '0')}`, role: 'customer', password: 'hash', resetPasswordOTP: 'code' })));
    const first = await ok(as(place.admin, 'GET', '/api/users?page=1&limit=25'));
    assert.deepEqual([first.users.length, first.total, first.pages], [25, 65, 3]);
    const find = async (text) => (await ok(as(place.admin, 'GET', `/api/users?page=1&search=${encodeURIComponent(text)}`)));
    assert.equal((await find('guest7@many')).users[0].lastName, 'No7');
    assert.equal((await find('03330000012')).total, 1);
    assert.equal((await find('.*')).total, 0, 'a search is text, not a pattern');
    assert.equal((await ok(as(place.admin, 'GET', '/api/users?page=1&search[$ne]=x'))).total, 65);
    assert.ok(!/hash|"password"|resetPassword(OTP|Expires)/.test(JSON.stringify(first)));
    assert.equal(await status(as(manager, 'GET', '/api/users?page=1')), 403);
  });

  test('the stock report adds up every kind of movement', async () => {
    const [flour, oil] = [oid(), oid()]; const move = (ingredient, type, quantity, change, value, more) => ({ _id: oid(), ingredient, name: ingredient === flour ? 'Flour' : 'Oil', unit: 'g', type, quantity, change, value, createdAt: new Date(), ...more });
    await put('IngredientMovement', [
      move(flour, 'received', 1000, 1000, 50), move(flour, 'undone', 100, -100, 5), move(flour, 'used', 300, -300, 15), move(flour, 'returned', 50, 50, 2.5),
      move(flour, 'waste', 40, -40, 2, { cause: 'spoiled' }), move(flour, 'waste', 30, 0, 1.5, { cause: 'cancelled' }), move(flour, 'waste', 10, -10, null, { cause: 'spoiled' }),
      move(flour, 'count', 0, 0, null), move(oil, 'count', 20, -20, 4), move(oil, 'count', 5, 5, 1), move(oil, 'count', 5, 5, null),
    ]);
    const { rows, byCause, unpriced } = await require('../services/ingredientService').stockReport(null);
    const row = (name) => rows.find((r) => r.name === name);
    assert.deepEqual([row('Flour').received, row('Flour').used, row('Flour').wasted, row('Flour').wasteValue, row('Flour').difference], [900, 220, 80, 3.5, 0]);
    assert.deepEqual([row('Oil').difference, row('Oil').differenceValue], [-10, -3]);
    assert.deepEqual(byCause, { spoiled: 2, cancelled: 1.5 });
    assert.equal(unpriced, 2, 'waste without a price, and a difference without one');
  });
});
