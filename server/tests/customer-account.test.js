// What a customer can see, change and repeat with their own account.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, TRANSFER, open, as, ok, status, load, person, cook, deliver, User } = require('./helpers/restaurant');

describe('customer account', { skip: real ? false : skipNote }, () => {
  let place;
  let other;
  beforeEach(async () => { place = await open(); other = await person('customer', 'other'); });
  const HOME = { label: 'Home', street: 'House 1, Street 2', area: 'Gulberg', city: 'Lahore' };
  const addresses = (by = place.customer) => ok(as(by, 'GET', '/api/auth/addresses')).then((r) => r.addresses);

  test('several addresses, exactly one of them the default', async () => {
    await ok(as(place.customer, 'POST', '/api/auth/addresses', HOME));
    const [, work] = (await ok(as(place.customer, 'POST', '/api/auth/addresses', { ...HOME, label: 'Work', street: 'Office 9' }))).addresses;
    assert.deepEqual((await addresses()).map((a) => [a.label, a.isDefault]), [['Home', true], ['Work', false]]);
    await ok(as(place.customer, 'PUT', `/api/auth/addresses/${work._id}`, { landmark: 'Blue gate', isDefault: true }));
    assert.deepEqual((await addresses()).map((a) => [a.street, a.landmark, a.isDefault]), [['House 1, Street 2', undefined, false], ['Office 9', 'Blue gate', true]]);
    await ok(as(place.customer, 'DELETE', `/api/auth/addresses/${work._id}`));
    assert.deepEqual((await addresses()).map((a) => a.isDefault), [true]);
  });

  test('addresses belong to one person', async () => {
    const [mine] = (await ok(as(place.customer, 'POST', '/api/auth/addresses', HOME))).addresses;
    assert.equal(await status(as(other, 'PUT', `/api/auth/addresses/${mine._id}`, { street: 'Stolen' })), 404);
    assert.equal(await status(as(other, 'DELETE', `/api/auth/addresses/${mine._id}`)), 404);
    assert.equal(await status(as(null, 'GET', '/api/auth/addresses')), 401);
    assert.deepEqual(await addresses(other), []);
    assert.equal((await addresses())[0].street, HOME.street);
  });

  test('nonsense is refused', async () => {
    for (const bad of [{ street: '' }, { street: { a: 1 } }, { street: 'x'.repeat(600) }, { isDefault: 'yes' }]) {
      assert.equal(await status(as(place.customer, 'POST', '/api/auth/addresses', { ...HOME, ...bad })), 400, JSON.stringify(bad).slice(0, 60));
    }
    for (const bad of [{ firstName: { a: 1 } }, { firstName: ' ' }, { phone: 'call me' }, { avatar: 'javascript:alert(1)' }, { addresses: 'none' }, { addresses: [{ street: 5 }] }, { favorites: ['x'] }]) {
      assert.equal(await status(as(place.customer, 'PUT', '/api/auth/profile', bad)), 400, JSON.stringify(bad));
    }
    const saved = await ok(as(place.customer, 'PUT', '/api/auth/profile', { firstName: ' Sana ', phone: '0300 1234567', role: 'admin', walletBalance: 99999, loyaltyPoints: 5 }));
    assert.equal(saved.firstName, 'Sana');
    const user = await User.findById(place.customer.id).lean();
    assert.deepEqual([user.role, user.walletBalance, user.loyaltyPoints, user.phone], ['customer', 0, 0, '0300 1234567']);
  });

  test('two addresses added at the same moment are both kept', async () => {
    await Promise.all(['A', 'B', 'C'].map((label) => ok(as(place.customer, 'POST', '/api/auth/addresses', { ...HOME, label }))));
    const all = await addresses();
    assert.deepEqual(all.map((a) => a.label).sort(), ['A', 'B', 'C']);
    assert.equal(all.filter((a) => a.isDefault).length, 1);
  });

  test('order history comes in pages and holds only my orders', async () => {
    for (let i = 0; i < 3; i += 1) await place.order();
    const cancelled = await place.order();
    await ok(as(place.customer, 'POST', `/api/orders/${cancelled._id}/cancel`));
    await place.order({}, other);
    const mine = (query) => ok(as(place.customer, 'GET', `/api/orders/myorders?${query}`));
    const first = await mine('state=active&limit=2');
    assert.equal(first.orders.length, 2);
    assert.deepEqual([first.total, first.pages], [3, 2]);
    assert.equal((await mine('state=active&limit=2&page=2')).orders.length, 1);
    const past = await mine('state=finished&page=1');
    assert.deepEqual(past.orders.map((o) => o.status), ['CANCELLED']);
    assert.equal((await ok(as(place.customer, 'GET', '/api/orders/myorders'))).orders.length, 4);
  });

  test('a customer never receives notes or names meant for staff', async () => {
    const order = await place.order();
    await ok(as(place.chef, 'PUT', `/api/orders/${order._id}/start`));
    await ok(as(place.chef, 'PUT', `/api/orders/${order._id}/dispatch`, { chefFeedback: 'fussy guest' }));
    await deliver(place, order._id);
    const [mine] = (await ok(as(place.customer, 'GET', '/api/orders/myorders'))).orders;
    const tracked = await ok(as(place.customer, 'GET', `/api/orders/${order._id}`));
    for (const seen of [mine, tracked]) {
      const text = JSON.stringify(seen);
      assert.ok(!/fussy|requestKey|chefFeedback/.test(text), text);
      assert.ok(!text.includes(place.chef.id) && !text.includes(place.rider.id), text);
    }
  });

  test('tracking shows each step with its time, and the rider only while they are coming', async () => {
    const order = await place.order();
    const track = (by = place.customer) => ok(as(by, 'GET', `/api/orders/${order._id}`));
    assert.equal((await track()).canCancel, true);
    await cook(place, order._id);
    for (const step of ['claim', 'accept', 'pickup']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${order._id}`));
    const onTheWay = await track();
    assert.deepEqual(onTheWay.timeline.map((t) => t.status), ['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP']);
    assert.ok(onTheWay.timeline.every((t) => !Number.isNaN(Date.parse(t.at))));
    assert.ok(onTheWay.rider.phone);
    assert.deepEqual([onTheWay.canCancel, onTheWay.canReview], [false, false]);
    assert.equal(onTheWay.itemsPrice + onTheWay.taxPrice + onTheWay.shippingPrice, onTheWay.totalPrice);
    await ok(as(place.rider, 'POST', `/api/rider/arrived/${order._id}`));
    await ok(as(place.rider, 'POST', `/api/rider/delivered/${order._id}`, { cashCollected: true }));
    const done = await track();
    assert.equal(done.rider?.phone, undefined);
    assert.equal(done.canReview, true);
    assert.equal(await status(as(other, 'GET', `/api/orders/${order._id}`)), 404);
    assert.equal(await status(as(other, 'GET', `/api/orders/${order._id}/receipt`)), 404);
  });

  test('a promised time comes from recent orders, or there is none', async () => {
    const Order = require('../models/Order');
    const { calculateETA } = require('../services/ETAService');
    const first = await place.order();
    await calculateETA(first._id);
    assert.equal((await load(first._id)).estimatedDeliveryTime, undefined);
    const start = Date.now() - 24 * 3600000;
    await Order.insertMany([30, 32, 35, 40, 90].map((minutes, i) => ({
      user: other.id, orderItems: [], orderType: 'delivery', paymentMethod: 'cod', status: 'DELIVERED', orderNumber: `OLD-${i}`,
      shippingAddress: { phoneNumber: '1', address: 'x' }, createdAt: new Date(start), deliveredAt: new Date(start + minutes * 60000),
    })));
    const order = await place.order();
    await calculateETA(order._id);
    const saved = await load(order._id);
    const after = (date) => Math.round((date - saved.createdAt) / 60000);
    assert.deepEqual([after(saved.estimatedFrom), after(saved.estimatedDeliveryTime)], [32, 40]);
  });

  test('a repeated checkout finds the first order, even if the dish has sold out since', async () => {
    const last = await place.product({ name: 'Last one', trackStock: true, countInStock: 1 });
    const buy = () => place.tryOrder({ dish: last, requestId: 'one-checkout' });
    const [first, ...again] = await Promise.all([buy(), buy(), buy()]);
    await require('../models/Product').updateOne({ _id: last._id }, { $set: { isAvailable: false } });
    const retry = await buy();
    const ids = new Set([first, ...again, retry].map((r) => r.body._id));
    assert.equal(ids.size, 1, JSON.stringify([first, ...again, retry].map((r) => [r.status, r.body.message])));
    assert.equal(retry.status, 200);
    assert.equal((await place.tryOrder({ requestId: 'one-checkout' }, other)).status, 201, 'another customer\'s id is another order');
  });

  test('nothing about the address is made up', async () => {
    const { shippingAddress } = await place.order();
    assert.deepEqual([shippingAddress.city, shippingAddress.area, shippingAddress.postalCode].filter(Boolean), []);
  });

  test('deleting an account removes the person and keeps the sale', async () => {
    const running = await place.order();
    const refused = await as(place.customer, 'DELETE', '/api/auth/delete');
    assert.equal(refused.status, 409);
    assert.ok(await User.findById(place.customer.id));
    await cook(place, running._id);
    await deliver(place, running._id);
    await ok(as(place.customer, 'POST', '/api/reviews', { orderId: running._id, rating: 4, comment: 'Good', mayPublish: true }));
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
    const transfer = await place.order({ paymentMethod: TRANSFER, paymentReference: 'TRX-12345' });
    await ok(as(place.customer, 'POST', `/api/orders/${transfer._id}/cancel`));
    const res = await ok(as(place.customer, 'DELETE', '/api/auth/delete'));
    assert.match(res.message, /kept/i);
    assert.equal(await User.findById(place.customer.id), null);
    const kept = await load(running._id);
    assert.equal(kept.totalPrice, running.totalPrice);
    assert.ok(!JSON.stringify(kept.shippingAddress).match(/0300|House/), JSON.stringify(kept.shippingAddress));
    assert.equal(await require('../models/Notification').countDocuments({ user: place.customer.id }), 0);
    const review = await require('../models/Review').findOne({ order: running._id }).lean();
    assert.equal(review.isPublic, false);
    assert.equal(await status(as(place.admin, 'POST', `/api/payments/orders/${running._id}/refund`, { amount: 100, method: 'transfer', account: TRANSFER, reason: 'Cold food' })), 200, 'money can still be given back');
  });
});
