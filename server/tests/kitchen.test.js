// Slice B on a real MongoDB: the kitchen's view of an order.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, person, mongoose } = require('./helpers/restaurant');

describe('Kitchen', { skip: real ? false : skipNote }, () => {
  let place;
  let second;
  beforeEach(async () => {
    place = await open();
    second = await place.product({ name: 'Naan', price: 50 });
  });
  const twoDishes = () => place.order({
    items: [{ product: String(place.dish._id), qty: 1 }, { product: String(second._id), qty: 2 }],
  });
  const tick = (order, i, to = 'ready') => as(place.chef, 'PATCH', '/api/chef/order/item-status', {
    orderId: order._id, itemId: order.orderItems[i]._id, status: to,
  });

  test('ticking dishes starts the order, and the last dish makes it ready', async () => {
    const order = await twoDishes();
    await ok(tick(order, 0));
    let now = await load(order._id);
    assert.equal(now.status, 'PREPARING');
    assert.deepEqual(now.orderItems.map((i) => i.status), ['ready', 'pending'], 'the other dish is untouched');
    await ok(tick(order, 1));
    now = await load(order._id);
    assert.equal(now.status, 'READY_FOR_DELIVERY');
    assert.deepEqual(now.statusHistory.map((h) => h.status), ['PENDING', 'PREPARING', 'READY_FOR_DELIVERY']);
    assert.equal(String(now.chef), place.chef.id);
  });

  test('two dishes ticked at the same moment are both kept', async () => {
    for (let i = 0; i < 5; i++) {
      const order = await twoDishes();
      await Promise.all([ok(tick(order, 0)), ok(tick(order, 1))]);
      assert.equal((await load(order._id)).status, 'READY_FOR_DELIVERY');
    }
  });

  test('a dish can be un-ticked while cooking, but not once the order is ready or finished', async () => {
    const order = await twoDishes();
    await ok(tick(order, 0));
    await ok(tick(order, 0, 'preparing'));
    assert.equal((await load(order._id)).orderItems[0].status, 'preparing');
    await ok(as(place.chef, 'PUT', `/api/orders/${order._id}/ready`));
    assert.equal(await status(tick(order, 0, 'preparing')), 409);
  });

  test('the kitchen cannot deliver, cancel or refuse orders by other means', async () => {
    const order = await twoDishes();
    for (const wanted of ['DELIVERED', 'CANCELLED', 'OUT_FOR_DELIVERY']) {
      assert.equal(await status(as(place.chef, 'PATCH', '/api/chef/order/status', { id: order._id, status: wanted })), 403);
    }
    assert.equal(await status(as(place.chef, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'No reason' })), 404);
  });

  test('urgent orders come first, then the oldest, without customer email addresses', async () => {
    const [first, , vip] = [await twoDishes(), await twoDishes(), await twoDishes()];
    await ok(as(place.admin, 'PATCH', `/api/orders/${vip._id}/priority`, { priority: 'urgent' }));
    assert.equal(await status(as(place.chef, 'PATCH', `/api/orders/${first._id}/priority`, { priority: 'urgent' })), 403);
    assert.equal(await status(as(place.admin, 'PATCH', `/api/orders/${first._id}/priority`, { priority: 'soon' })), 400);
    const queue = await ok(as(place.chef, 'GET', '/api/chef/orders'));
    assert.deepEqual(queue.slice(0, 2).map((o) => o._id), [vip._id, first._id]);
    assert.ok(!JSON.stringify(queue).includes('@example.test'));
  });

  test('late orders are counted only while the kitchen still has them', async () => {
    const [late, finished] = [await twoDishes(), await twoDishes()];
    await ok(as(place.chef, 'PUT', `/api/orders/${finished._id}/ready`));
    await mongoose.connection.collection('orders').updateMany({}, { $set: { createdAt: new Date(Date.now() - 3 * 3600e3) } });
    const stats = await ok(as(place.chef, 'GET', '/api/chef/stats'));
    assert.deepEqual([stats.delayed, stats.pending, stats.ready], [1, 1, 1]);
    assert.ok(late);
  });

  describe('Sold out', () => {
    test('a chef marks a dish sold out: it stays on the menu but cannot be ordered', async () => {
      const url = `/api/products/${place.dish._id}/availability`;
      await ok(as(place.admin, 'GET', '/api/products')); // fill the menu cache
      assert.equal(await status(as(place.customer, 'PATCH', url, { isAvailable: false })), 403);
      assert.equal(await status(as(place.chef, 'PATCH', url, { isAvailable: 'no' })), 400);
      await ok(as(place.chef, 'PATCH', url, { isAvailable: false }));
      const menu = await ok(as(null, 'GET', '/api/products'));
      assert.equal(menu.find((p) => p._id === String(place.dish._id)).isAvailable, false);
      const refused = await place.tryOrder();
      assert.equal(refused.status, 400);
      assert.match(refused.body.message, /Karahi/);
      await ok(as(place.chef, 'PATCH', url, { isAvailable: true }));
      await place.order();
    });

    test('a chef may change nothing else about a dish', async () => {
      assert.ok([401, 403].includes(await status(as(place.chef, 'PUT', `/api/products/${place.dish._id}`, { price: 1 }))));
    });

    test('editing one field of a dish keeps the others, including its sizes', async () => {
      const sized = await place.product({ name: 'Tikka', hasVariants: true, variants: [{ name: 'Half', price: 300 }, { name: 'Full', price: 550 }] });
      const changed = await ok(as(place.admin, 'PUT', `/api/products/${sized._id}`, { price: 310, spicyLevel: 2, isVegetarian: false }));
      assert.deepEqual([changed.price, changed.spicyLevel, changed.variants.length, changed.hasVariants], [310, 2, 2, true]);
      const plain = await ok(as(place.admin, 'PUT', `/api/products/${sized._id}`, { hasVariants: false, variants: [] }));
      assert.equal(plain.variants.length, 0);
    });
  });

  test('a chef on leave can look but not cook', async () => {
    const order = await place.order();
    const Staff = require('../models/Staff');
    const chef = await person('chef', 'resting');
    await Staff.create({ name: 'Resting', email: chef.email, phone: '0300', role: 'Chef', status: 'On Leave' });
    assert.equal(await status(as(chef, 'PUT', `/api/orders/${order._id}/start`)), 403);
    assert.equal(await status(as(chef, 'PATCH', `/api/products/${place.dish._id}/availability`, { isAvailable: false })), 403);
  });
});
