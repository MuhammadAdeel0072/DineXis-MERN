// Slice A on a real MongoDB: the life of an order through the public API.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, deliver, tally, person, request, mongoose } = require('./helpers/restaurant');

describe('Order lifecycle', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });

  describe('Placing an order', () => {
    test('type, order note and item notes are saved and reach the kitchen', async () => {
      const order = await place.order({
        items: [{ product: String(place.dish._id), qty: 2, notes: 'Nut allergy' }],
        orderType: 'pickup', specialInstructions: 'Ring when ready', shippingAddress: { phoneNumber: '03001112222' },
      });
      assert.equal(order.shippingPrice, 0);
      const [seen] = await ok(as(place.chef, 'GET', '/api/chef/orders'));
      assert.equal(seen.orderType, 'pickup');
      assert.equal(seen.specialInstructions, 'Ring when ready');
      assert.equal(seen.orderItems[0].notes, 'Nut allergy');
    });

    test('an older app that sends no type places a delivery, with an address required', async () => {
      assert.equal((await place.order()).orderType, 'delivery');
      assert.equal(await status(place.tryOrder({ shippingAddress: { phoneNumber: '0300' } })), 400);
      assert.equal(await status(place.tryOrder({ orderType: 'teleport' })), 400);
    });

    test('200 orders placed together get 200 different numbers, skipping old ones in use', async () => {
      await mongoose.connection.collection('orders').insertOne({ orderNumber: 'DX-000005' });
      const orders = [];
      for (let batch = 0; batch < 4; batch++) orders.push(...await Promise.all(Array.from({ length: 50 }, () => place.order())));
      assert.equal(new Set(orders.map((o) => o.orderNumber)).size, 200);
      assert.ok(orders.every((o) => /^DX-\d{6}$/.test(o.orderNumber) && o.orderNumber !== 'DX-000005'));
    });

    test('one checkout sent five times at once creates one order', async () => {
      const sent = await Promise.all(Array.from({ length: 5 }, () => place.tryOrder({ requestId: 'checkout-1' })));
      assert.deepEqual(tally(sent), { 200: 4, 201: 1 });
      assert.equal(new Set(sent.map((r) => r.body._id)).size, 1);
      const other = await person('customer', 'other');
      assert.equal((await place.tryOrder({ requestId: 'checkout-1' }, other)).status, 201, 'another customer is not affected');
    });

    test('fee, tax and pickup follow the settings, and only an admin changes them', async () => {
      assert.equal((await place.order({ qty: 1 })).totalPrice, 500, 'defaults behave as before');
      assert.equal(await status(as(place.customer, 'PUT', '/api/settings', { deliveryFee: 1 })), 401);
      assert.equal(await status(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 200 })), 400);
      await ok(as(place.admin, 'PUT', '/api/settings', { deliveryFee: 120, freeDeliveryAbove: 0, taxRatePercent: 10, pickupEnabled: false }));
      const order = await place.order();
      assert.deepEqual([order.taxPrice, order.shippingPrice, order.totalPrice], [50, 120, 670]);
      assert.equal(await status(place.tryOrder({ orderType: 'pickup' })), 400);
      assert.equal((await request('GET', '/api/settings')).body.deliveryFee, 120, 'checkout can read them');
    });
  });

  describe('Moving through the steps', () => {
    test('customer to kitchen to rider to delivered, each step recorded once with who did it', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      await deliver(place, _id);
      const order = await load(_id);
      assert.deepEqual(order.statusHistory.map((h) => h.status),
        ['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'DELIVERED']);
      assert.equal(String(order.statusHistory[1].by), place.chef.id);
      assert.equal(String(order.statusHistory[7].by), place.rider.id);
      assert.equal(order.isPaid, true);
    });

    test('ten simultaneous starts give one history entry', async () => {
      const { _id } = await place.order();
      const all = await Promise.all(Array.from({ length: 10 }, () => as(place.chef, 'PUT', `/api/orders/${_id}/start`)));
      assert.deepEqual(tally(all), { 200: 10 });
      assert.equal((await load(_id)).statusHistory.filter((h) => h.status === 'PREPARING').length, 1);
    });

    test('a chef cannot restart an order a rider holds', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      await ok(as(place.rider, 'POST', `/api/rider/claim/${_id}`));
      assert.equal(await status(as(place.chef, 'PUT', `/api/orders/${_id}/start`)), 409);
      assert.equal(await status(as(place.chef, 'PATCH', '/api/chef/order/status', { id: _id, status: 'PREPARING' })), 409);
      assert.equal((await load(_id)).status, 'ASSIGNED');
    });

    test('five riders claiming one order: one gets it', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      const riders = await Promise.all([1, 2, 3, 4, 5].map((n) => person('rider', `rider${n}`)));
      const all = await Promise.all(riders.map((r) => as(r, 'POST', `/api/rider/claim/${_id}`)));
      assert.deepEqual(tally(all), { 200: 1, 409: 4 });
      const winner = riders[all.findIndex((r) => r.status === 200)];
      assert.equal(String((await load(_id)).rider), winner.id);
      assert.equal(await status(as(riders.find((r) => r !== winner), 'POST', `/api/rider/accept/${_id}`)), 403);
    });

    test('a rider cannot skip pickup', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      await ok(as(place.rider, 'POST', `/api/rider/claim/${_id}`));
      assert.equal(await status(as(place.rider, 'POST', `/api/rider/delivered/${_id}`, { cashCollected: true })), 409);
      assert.equal((await load(_id)).isPaid, false);
    });

    test('a pickup order is never offered to riders and is handed over by an admin', async () => {
      const { _id } = await place.order({ orderType: 'pickup' });
      await cook(place, _id);
      assert.equal((await ok(as(place.rider, 'GET', '/api/rider/available'))).length, 0);
      assert.equal(await status(as(place.rider, 'POST', `/api/rider/claim/${_id}`)), 409);
      await ok(as(place.admin, 'PUT', `/api/orders/${_id}/status`, { status: 'delivered' }));
    });

    test('orders stored before the update open and move on', async () => {
      const raw = mongoose.connection.collection('orders');
      const user = new mongoose.Types.ObjectId(place.customer.id);
      const old = (n, fields) => ({
        user, orderNumber: `DX-${n}`, orderType: 'dine-in', totalPrice: 500, paymentMethod: 'cod', isPaid: false,
        shippingAddress: { phoneNumber: '0300', address: 'Old street' }, createdAt: new Date(),
        orderItems: [{ name: 'Karahi', qty: 1, image: '/k.jpg', price: 500, product: place.dish._id, status: 'pending' }],
        statusHistory: [{ status: 'PENDING', timestamp: new Date() }], ...fields,
      });
      const { insertedIds } = await raw.insertMany([old(900001, { status: 'PENDING' }), old(900002, { status: 'PACKED' })]);
      for (const id of Object.values(insertedIds)) {
        await ok(as(place.customer, 'GET', `/api/orders/${id}`));
        await ok(as(place.chef, 'PUT', `/api/orders/${id}/ready`));
        await deliver(place, id);
      }
      assert.equal((await ok(as(place.admin, 'GET', '/api/orders'))).length, 2);
      assert.equal((await ok(as(place.customer, 'GET', '/api/orders/myorders'))).orders.length, 2);
    });
  });

  describe('Cancelling', () => {
    test('a customer can cancel only their own order, and only before it is started', async () => {
      const { _id } = await place.order();
      const other = await person('customer', 'other');
      assert.equal(await status(as(other, 'POST', `/api/orders/${_id}/cancel`)), 404);
      await ok(as(place.customer, 'POST', `/api/orders/${_id}/cancel`));
      assert.equal((await load(_id)).status, 'CANCELLED');

      const started = await place.order();
      await ok(as(place.chef, 'PUT', `/api/orders/${started._id}/start`));
      assert.equal(await status(as(place.customer, 'POST', `/api/orders/${started._id}/cancel`)), 409);
    });

    test('an admin cancels a started order with a reason, but never a delivered one', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      assert.equal(await status(as(place.admin, 'POST', `/api/orders/${_id}/cancel`)), 400, 'reason needed');
      await ok(as(place.admin, 'POST', `/api/orders/${_id}/cancel`, { reason: 'Kitchen fire' }));
      const order = await load(_id);
      assert.deepEqual([order.status, order.cancelReason, String(order.cancelledBy)], ['CANCELLED', 'Kitchen fire', place.admin.id]);

      const done = await place.order();
      await cook(place, done._id);
      await deliver(place, done._id);
      assert.equal(await status(as(place.admin, 'POST', `/api/orders/${done._id}/cancel`, { reason: 'Too late' })), 409);
    });

    test('starting and cancelling at the same moment leave one clear result', async () => {
      for (let i = 0; i < 6; i++) {
        const { _id } = await place.order();
        const [start, cancel] = await Promise.all([
          as(place.chef, 'PUT', `/api/orders/${_id}/start`), as(place.customer, 'POST', `/api/orders/${_id}/cancel`),
        ]);
        const order = await load(_id);
        assert.deepEqual([start.status, cancel.status], order.status === 'CANCELLED' ? [409, 200] : [200, 409]);
      }
    });
  });

  test('the order list pages, filters and searches on the server', async () => {
    const made = [];
    for (let i = 0; i < 7; i++) made.push(await place.order({ orderType: i < 2 ? 'pickup' : 'delivery' }));
    await ok(as(place.chef, 'PUT', `/api/orders/${made[6]._id}/start`));
    const list = (q) => ok(as(place.admin, 'GET', `/api/orders?${q}`));
    const [one, three] = [await list('page=1&limit=3'), await list('page=3&limit=3')];
    assert.deepEqual([one.total, one.pages, one.orders.length, three.orders.length], [7, 3, 3, 1]);
    assert.equal(one.orders[0]._id, made[6]._id, 'newest first');
    assert.deepEqual(one.orders[0].nextStatuses, ['READY_FOR_DELIVERY', 'CANCELLED']);
    assert.deepEqual([one.counts.new, one.counts.kitchen], [6, 1]);
    assert.equal((await list('limit=50&type=pickup')).total, 2);
    assert.equal((await list('limit=50&status=kitchen')).total, 1);
    assert.equal((await list(`limit=50&search=%23${made[3].orderNumber}`)).total, 1);
    assert.equal((await list('limit=50&search=.*')).total, 0, 'search text is not a pattern');
    assert.equal(await status(as(place.admin, 'GET', '/api/orders?status=nonsense&limit=5')), 400);
    assert.equal(await status(as(place.customer, 'GET', '/api/orders?page=1')), 401);
  });
});
