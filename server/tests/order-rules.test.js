// Order rules without a database.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { ORDER_STATUSES, nextStatuses, canMove, canReassign, normalizeStatus, isDelivery } = require('../services/orderRules');

const delivery = (status) => ({ status, orderType: 'delivery' });
const pickup = (status) => ({ status, orderType: 'pickup' });

describe('Order status rules', () => {
  // Written out in full on purpose: a change to the rules must be made twice.
  const DELIVERY = {
    SCHEDULED: 'RECEIVED CANCELLED',
    PENDING: 'RECEIVED PREPARING CANCELLED',
    RECEIVED: 'PREPARING CANCELLED',
    PREPARING: 'READY_FOR_DELIVERY CANCELLED',
    COOKED: 'PACKED READY_FOR_DELIVERY CANCELLED',
    PACKED: 'READY_FOR_DELIVERY CANCELLED',
    READY_FOR_DELIVERY: 'DISPATCHED ASSIGNED ACCEPTED OUT_FOR_DELIVERY CANCELLED',
    DISPATCHED: 'ASSIGNED ACCEPTED OUT_FOR_DELIVERY CANCELLED',
    ASSIGNED: 'ACCEPTED CANCELLED',
    ACCEPTED: 'PICKED_UP CANCELLED',
    PICKED_UP: 'ARRIVED DELIVERED DELIVERY_FAILED CANCELLED',
    ARRIVED: 'DELIVERED DELIVERY_FAILED CANCELLED',
    OUT_FOR_DELIVERY: 'DELIVERED DELIVERY_FAILED CANCELLED',
    DELIVERY_FAILED: 'CANCELLED',
    DELIVERED: '',
    CANCELLED: '',
  };

  test('every pair of statuses is either listed or refused', () => {
    assert.deepEqual(Object.keys(DELIVERY).sort(), [...ORDER_STATUSES].sort());
    for (const from of ORDER_STATUSES) {
      const allowed = DELIVERY[from].split(' ').filter(Boolean);
      for (const to of ORDER_STATUSES) assert.equal(canMove(delivery(from), to), allowed.includes(to), `${from} to ${to}`);
    }
  });

  test('a manager changes the rider only until the food leaves, or after it came back', () => {
    const from = (to, make = delivery) => ORDER_STATUSES.filter((status) => canReassign(make(status), to));
    assert.deepEqual(from('ASSIGNED'), ['READY_FOR_DELIVERY', 'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED']);
    assert.deepEqual(from('READY_FOR_DELIVERY'), ['ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED']);
    for (const to of ORDER_STATUSES) assert.deepEqual(from(to, pickup), []);
  });

  test('a pickup order is handed over at the counter and never goes to a rider', () => {
    assert.deepEqual(nextStatuses(pickup('READY_FOR_DELIVERY')), ['DELIVERED', 'CANCELLED']);
    for (const from of ORDER_STATUSES) {
      for (const to of ['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY', 'DISPATCHED']) assert.equal(canMove(pickup(from), to), false);
    }
  });

  test('every unfinished status can still reach the end, so no old order is stuck', () => {
    for (const make of [delivery, pickup]) {
      for (const start of ['SCHEDULED', 'PENDING', 'COOKED', 'PACKED', 'READY_FOR_DELIVERY']) {
        const seen = new Set([start]);
        for (const status of seen) for (const next of nextStatuses(make(status))) seen.add(next);
        assert.ok(seen.has('DELIVERED'), `${start} never finishes`);
      }
    }
  });

  test('an old order stored as dine-in is still treated as a delivery', () => {
    assert.equal(isDelivery({ orderType: 'dine-in' }), true);
    assert.equal(isDelivery({}), true);
    assert.equal(isDelivery({ orderType: 'dine-in', source: 'counter' }), false);
  });

  test('names from older clients still work, and nonsense does not', () => {
    assert.equal(normalizeStatus('ready'), 'READY_FOR_DELIVERY');
    assert.equal(normalizeStatus(' Out-For-Delivery '), 'OUT_FOR_DELIVERY');
    assert.equal(normalizeStatus('delivered'), 'DELIVERED');
    for (const bad of ['', 'eaten', null, { $ne: 1 }]) assert.equal(normalizeStatus(bad), null);
  });
});
