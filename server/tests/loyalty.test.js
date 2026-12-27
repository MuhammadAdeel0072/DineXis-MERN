// Points are given when an order is delivered, once, and never before.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, deliver, person, load, mongoose } = require('./helpers/restaurant');

describe('Loyalty points', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });
  const user = () => mongoose.model('User').findById(place.customer.id || place.customer._id).lean();
  const points = async () => (await user()).loyaltyPoints;

  test('ordering and cooking give none; the rider handing it over gives them once', async () => {
    const order = await place.order();
    assert.equal(await points(), 0);
    await cook(place, order._id);
    assert.equal(await points(), 0);
    await deliver(place, order._id);
    assert.equal(await points(), 50);
    assert.equal((await load(order._id)).loyaltyPointsEarned, 50);
    await as(place.rider, 'POST', `/api/rider/delivered/${order._id}`, { cashCollected: true }); // sent again
    await as(place.admin, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' });
    assert.equal(await points(), 50);
  });

  test('a cancelled order gives none', async () => {
    const order = await place.order();
    await ok(as(place.admin, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest called' }));
    assert.equal(await points(), 0);
  });

  test('a failed delivery gives none', async () => {
    const order = await place.order();
    await cook(place, order._id);
    for (const step of ['claim', 'accept', 'pickup', 'arrived']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${order._id}`));
    await ok(as(place.rider, 'POST', `/api/rider/failed/${order._id}`, { reason: 'other', note: 'Nobody at home' }));
    assert.equal((await load(order._id)).status, 'DELIVERY_FAILED');
    assert.equal(await points(), 0);
  });

  test('an order collected at the counter gives them, also when two are handed over at once', async () => {
    const cashier = await person('cashier');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    const orders = [await place.order({ orderType: 'pickup', qty: 6 }), await place.order({ orderType: 'pickup', qty: 6 })];
    for (const o of orders) await cook(place, o._id);
    const hand = (o) => status(as(cashier, 'PUT', `/api/orders/${o._id}/status`, { status: 'DELIVERED' }));
    assert.deepEqual(await Promise.all([...orders, orders[0]].map(hand)), [200, 200, 200]);
    const saved = await user();
    assert.deepEqual([saved.loyaltyPoints, saved.loyaltyTier], [600, 'Silver']);
  });
});
