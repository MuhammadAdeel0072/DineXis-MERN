// Slice G on a real MongoDB: assigning riders, failed deliveries, rider cash.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, deliver, tally, person, mongoose, socket } = require('./helpers/restaurant');

describe('Delivery', { skip: real ? false : skipNote }, () => {
  let place; let manager; let cashier; let second;
  beforeEach(async () => {
    place = await open();
    [manager, cashier, second] = [await person('manager'), await person('cashier'), await person('rider', 'second')];
  });
  const cooked = async (fields) => { const order = await place.order(fields); await cook(place, order._id); return order; };
  const assign = (order, rider, by = manager, reason) => as(by, 'PUT', `/api/orders/${order._id}/rider`, { riderId: rider?.id ?? null, reason });
  const step = (who, name, order, body) => as(who, 'POST', `/api/rider/${name}/${order._id}`, body);
  const go = async (who, order, ...steps) => { for (const name of steps) await ok(step(who, name, order)); };

  describe('Assigning', () => {
    test('a manager assigns a rider, moves the order to another, and takes it back', async () => {
      const order = await cooked();
      const first = await ok(assign(order, place.rider));
      assert.deepEqual([first.status, first.rider], ['ASSIGNED', place.rider.id]);
      await go(place.rider, order, 'accept');
      await ok(assign(order, second, manager, 'First rider is far away'));
      assert.equal(await status(step(place.rider, 'pickup', order)), 403);
      assert.deepEqual([(await load(order._id)).status, String((await load(order._id)).rider)], ['ASSIGNED', second.id]);
      await ok(assign(order, null));
      const back = await load(order._id);
      assert.deepEqual([back.status, back.rider ?? null, back.riderName ?? null], ['READY_FOR_DELIVERY', null, null]);
      assert.ok((await ok(as(place.rider, 'GET', '/api/rider/available'))).some((o) => o._id === order._id));
      const reasons = back.statusHistory.map((h) => h.reason).filter(Boolean);
      assert.deepEqual(reasons, ['First rider is far away']);
    });

    test('only managers assign, only to a rider at work, and only orders that can go out', async () => {
      const order = await cooked();
      for (const who of [cashier, place.chef, place.customer]) assert.ok([401, 403].includes(await status(assign(order, place.rider, who))));
      assert.equal(await status(assign(order, place.chef)), 400);
      assert.equal(await status(as(manager, 'PUT', `/api/orders/${order._id}/rider`, { riderId: 'nobody' })), 400);
      const staff = await ok(as(place.admin, 'POST', '/api/staff', { name: 'second', email: second.email, phone: '1', role: 'Rider' }));
      await ok(as(place.admin, 'PUT', `/api/staff/${staff.staff._id}`, { status: 'On Leave' }));
      assert.equal(await status(assign(order, second)), 409);
      assert.equal(await status(assign(await place.order(), place.rider)), 409, 'not cooked yet');
      assert.equal(await status(assign(await cooked({ orderType: 'pickup' }), place.rider)), 409);
      await ok(assign(order, place.rider));
      await go(place.rider, order, 'accept', 'pickup');
      assert.equal(await status(assign(order, second)), 409, 'the food has left with the rider');
    });

    test('accepting and reassigning at the same moment leaves one clear answer', async () => {
      for (let round = 0; round < 4; round += 1) {
        const order = await cooked();
        await ok(assign(order, place.rider));
        const [moved, accepted] = await Promise.all([assign(order, second), step(place.rider, 'accept', order)]);
        assert.equal(moved.status, 200);
        assert.ok([200, 403].includes(accepted.status));
        const now = await load(order._id);
        assert.deepEqual([now.status, String(now.rider)], ['ASSIGNED', second.id]);
      }
    });
  });

  describe('Failed deliveries', () => {
    test('a rider reports why, the order is sent again, and both attempts are kept', async () => {
      const order = await cooked();
      await go(place.rider, order, 'claim', 'accept', 'pickup');
      assert.equal(await status(step(place.rider, 'failed', order, { reason: 'bored' })), 400);
      assert.equal(await status(step(place.rider, 'failed', order, { reason: 'other' })), 400, 'other needs a note');
      assert.equal(await status(step(second, 'failed', order, { reason: 'wrong_address' })), 403);
      await ok(step(place.rider, 'failed', order, { reason: 'customer_unreachable', note: 'Called 3 times' }));
      assert.equal((await load(order._id)).status, 'DELIVERY_FAILED');
      assert.equal(await status(step(second, 'claim', order)), 409, 'a manager decides what happens next');
      await ok(assign(order, second));
      await go(second, order, 'accept', 'pickup', 'arrived');
      await ok(step(second, 'delivered', order, { cashCollected: true }));
      const done = await load(order._id);
      assert.equal(done.status, 'DELIVERED');
      assert.deepEqual(done.deliveryFailures.map((f) => [f.reason, f.note, String(f.rider)]), [['customer_unreachable', 'Called 3 times', place.rider.id]]);
    });

    test('a failed order can be cancelled, and its food is recorded as wasted', async () => {
      await ok(as(place.admin, 'PUT', `/api/inventory/${place.dish._id}/tracking`, { trackStock: true, count: 5 }));
      const order = await cooked();
      await go(place.rider, order, 'claim', 'accept', 'pickup', 'arrived');
      await ok(step(place.rider, 'failed', order, { reason: 'customer_refused' }));
      await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Customer refused' }));
      const { movements } = await ok(as(manager, 'GET', '/api/inventory/movements'));
      assert.deepEqual([movements[0].type, movements[0].balanceAfter], ['waste', 4]);
    });

    test('it cannot fail before leaving, or after the cash was taken', async () => {
      const order = await cooked();
      await go(place.rider, order, 'claim', 'accept');
      assert.equal(await status(step(place.rider, 'failed', order, { reason: 'vehicle_problem' })), 409);
      await go(place.rider, order, 'pickup', 'collect-cash');
      assert.equal(await status(step(place.rider, 'failed', order, { reason: 'wrong_address' })), 409);
    });

    test('a manager can report it when the rider cannot', async () => {
      const order = await cooked();
      await go(place.rider, order, 'claim', 'accept', 'pickup');
      const report = (by) => as(by, 'POST', `/api/orders/${order._id}/delivery-failed`, { reason: 'vehicle_problem' });
      assert.equal(await status(report(cashier)), 403);
      await ok(report(manager));
      assert.equal((await load(order._id)).status, 'DELIVERY_FAILED');
    });

    test('a finished delivery no longer shows the customer address to the rider', async () => {
      const order = await cooked();
      await deliver(place, order._id);
      const [mine] = await ok(as(place.rider, 'GET', '/api/rider/my-orders'));
      assert.deepEqual([mine.status, mine.shippingAddress?.phoneNumber, mine.shippingAddress?.address], ['DELIVERED', undefined, undefined]);
    });
  });

  describe('Customer privacy', () => {
    const SECRETS = ['House 1, Street 2', '03001112222', 'SECRET-REF'];
    const leaks = (data) => SECRETS.filter((secret) => JSON.stringify(data).includes(secret));

    test('live updates tell riders that something changed, not where customers live', async () => {
      const rider = await socket(second.token);
      try {
        const order = await cooked({ specialInstructions: 'SECRET-REF' });
        await ok(assign(order, second));
        await go(second, order, 'accept', 'pickup', 'arrived');
        await ok(step(second, 'delivered', order, { cashCollected: true }));
        await new Promise((r) => setTimeout(r, 500));
        assert.ok(rider.events.includes('orderDispatchReady') && rider.events.includes('orderUpdate'));
        const assigned = rider.payloads.find((e) => e.name === 'riderAssigned').payload;
        assert.deepEqual([assigned._id, assigned.rider, assigned.orderNumber, assigned.statusHistory.at(-1).role], [order._id, second.id, order.orderNumber, 'manager']);
        assert.deepEqual(rider.payloads.filter((e) => leaks(e).length).map((e) => e.name), []);
      } finally { rider.close(); }
    });

    test('the reply to "delivered" no longer contains the address', async () => {
      const order = await cooked();
      assert.deepEqual(leaks(await deliver(place, order._id)), []);
    });

    test('a cancelled order hides the address from the rider who had it', async () => {
      const order = await cooked();
      await go(place.rider, order, 'claim', 'accept', 'pickup');
      assert.equal(leaks(await ok(as(place.rider, 'GET', `/api/orders/${order._id}`))).length, 2);
      await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Customer called' }));
      assert.deepEqual(leaks(await ok(as(place.rider, 'GET', `/api/orders/${order._id}`))), []);
    });
  });

  describe('Rider cash', () => {
    const cashOf = async (rider = place.rider) => (await ok(as(rider, 'GET', '/api/rider/cash'))).cashInHand;
    const settle = (body, by = cashier, rider = place.rider) => as(by, 'POST', `/api/delivery/riders/${rider.id}/settle`, body);
    const openShift = (who = cashier) => ok(as(who, 'POST', '/api/shifts', { openingFloat: 0 }));
    const deliverTwo = async () => { for (let i = 0; i < 2; i += 1) await deliver(place, (await cooked())._id); };

    test('cash on delivery adds up until it is handed in, and lands in the cashier drawer', async () => {
      await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
      await deliverTwo();
      const transfer = await cooked({ paymentMethod: 'EasyPaisa', paymentReference: 'PAID-1' });
      await ok(as(manager, 'POST', `/api/payments/orders/${transfer._id}/verify`));
      await deliver(place, transfer._id);
      assert.equal(await cashOf(), 1000);
      const { riders } = await ok(as(cashier, 'GET', '/api/delivery/riders'));
      assert.deepEqual(riders.map((r) => [r._id, r.cashInHand]).sort((a, b) => b[1] - a[1]), [[place.rider.id, 1000], [second.id, 0]]);
      const detail = await ok(as(cashier, 'GET', `/api/delivery/riders/${place.rider.id}/cash`));
      assert.deepEqual(detail.payments.map((p) => p.amount), [500, 500]);
      assert.equal(await status(settle({ expectedCash: 1000, receivedCash: 1000 })), 409, 'needs an open shift');
      await openShift();
      const done = await ok(settle({ expectedCash: 1000, receivedCash: 1000 }));
      assert.deepEqual([done.status, done.difference], ['done', 0]);
      assert.equal(await cashOf(), 0);
      const closed = await ok(as(cashier, 'POST', '/api/shifts/current/close', { countedCash: 1000 }));
      assert.deepEqual([closed.totals.settlements, closed.difference], [1000, 0]);
    });

    test('settling twice at once counts the cash once', async () => {
      await deliverTwo();
      await openShift();
      await openShift(manager);
      const all = await Promise.all([settle({ expectedCash: 1000, receivedCash: 1000 }), settle({ expectedCash: 1000, receivedCash: 1000 }, manager), settle({ expectedCash: 1000, receivedCash: 1000 })]);
      assert.deepEqual(tally(all), { 201: 1, 409: 2 });
      assert.equal(await mongoose.connection.collection('ridersettlements').countDocuments({}), 1);
    });

    test('a new delivery since the screen was opened is noticed', async () => {
      await deliverTwo();
      await openShift();
      assert.equal(await status(settle({ expectedCash: 500, receivedCash: 500 })), 409);
    });

    test('missing cash needs a reason and approval by someone else', async () => {
      await deliverTwo();
      await openShift(manager);
      const short = (reason) => settle({ expectedCash: 1000, receivedCash: 900, reason }, manager);
      assert.equal(await status(short()), 400);
      const settlement = await ok(short('Gave too much change'));
      assert.deepEqual([settlement.status, settlement.difference], ['review', -100]);
      const approve = (by) => as(by, 'POST', `/api/delivery/settlements/${settlement._id}/approve`, { note: 'ok' });
      assert.equal(await status(approve(manager)), 403);
      assert.equal(await status(approve(cashier)), 403);
      await ok(approve(place.admin));
      assert.equal(await status(approve(place.admin)), 409);
      const { settlements } = await ok(as(manager, 'GET', '/api/delivery/settlements'));
      assert.deepEqual([settlements[0].status, settlements[0].approvedBy._id], ['done', place.admin.id]);
      const actions = (await ok(as(place.admin, 'GET', '/api/audit?area=rider'))).entries.map((e) => e.action);
      assert.deepEqual(actions, ['rider.approved', 'rider.settled']);
    });

    test('riders cannot settle, and see only their own cash', async () => {
      await deliverTwo();
      assert.equal(await status(settle({ expectedCash: 1000, receivedCash: 1000 }, place.rider)), 403);
      assert.equal(await status(as(second, 'GET', '/api/delivery/riders')), 403);
      assert.equal(await cashOf(second), 0);
    });
  });
});
