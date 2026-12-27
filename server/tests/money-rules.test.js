// Pure rules about days, money and roles. No database.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { businessDate, dayStart, dayRange } = require('../services/businessDay');
const { readPaymentMethod, paymentKind, isCash, referenceKey, assertPaidBefore } = require('../services/paymentRules');
const { readAmount } = require('../services/money');
const { can, permissionsOf, mayInvite, ROLE_PERMISSIONS } = require('../services/permissions');

const karachi = { timezone: 'Asia/Karachi', businessDayStartHour: 5 };
const status = (code) => (error) => (error.status || error.statusCode) === code;

describe('Business day', () => {
  test('a sale after midnight belongs to the day before, until the day starts', () => {
    assert.equal(businessDate(new Date('2026-03-01T23:59:59Z'), karachi), '2026-03-01'); // 04:59 on the 2nd
    assert.equal(businessDate(new Date('2026-03-02T00:00:00Z'), karachi), '2026-03-02'); // 05:00
  });

  test('a range covers whole days and nothing twice', () => {
    const { start, end } = dayRange('2026-02-28', '2026-02-28', karachi);
    assert.deepEqual([start.toISOString(), end.toISOString()], ['2026-02-28T00:00:00.000Z', '2026-03-01T00:00:00.000Z']);
    assert.deepEqual(dayRange('2026-03-01', '2026-03-01', karachi).start, end);
  });

  test('days are 23 or 25 hours long when the clocks change', () => {
    const london = { timezone: 'Europe/London', businessDayStartHour: 0 };
    const hours = (day) => { const { start, end } = dayRange(day, day, london); return (end - start) / 3600000; };
    assert.deepEqual([hours('2026-03-28'), hours('2026-03-29'), hours('2026-10-25')], [24, 23, 25]);
  });

  test('wrong dates are refused', () => {
    for (const bad of ['yesterday', '2026-13-01', '01/02/2026']) assert.throws(() => dayStart(bad, karachi), status(400));
    assert.throws(() => dayRange('2026-03-02', '2026-03-01', karachi), status(400));
  });
});

describe('Payment rules', () => {
  test('every spelling maps to one method, and others are refused', () => {
    assert.deepEqual([undefined, 'Cash on Delivery', 'easypaisa', 'Bank Transfer'].map(readPaymentMethod), ['cod', 'cod', 'EasyPaisa', 'Bank']);
    for (const bad of ['bitcoin', 'cod2']) assert.throws(() => readPaymentMethod(bad), status(400));
    assert.deepEqual(['cash', 'jazzcash', 'Bank (HBL)', 'Card'].map((paymentMethod) => paymentKind({ paymentMethod })), ['cash', 'JazzCash', 'Bank', 'other']);
    assert.equal(isCash({ paymentMethod: 'COD' }), true);
  });

  test('a reference is the same however it is typed', () => {
    assert.equal(referenceKey(' tx-12 34'), referenceKey('TX1234'));
    assert.equal(referenceKey(' - '), undefined);
  });

  test('food is not handed over before it is paid for', () => {
    const order = (paymentMethod, isPaid = false, totalPrice = 100) => ({ paymentMethod, isPaid, totalPrice });
    assert.throws(() => assertPaidBefore(order('cod'), 'DELIVERED'), status(409));
    assert.throws(() => assertPaidBefore(order('Bank'), 'PICKED_UP'), status(409));
    assertPaidBefore(order('cod'), 'PICKED_UP');
    assertPaidBefore(order('Bank'), 'PREPARING');
    assertPaidBefore(order('Bank', true), 'DELIVERED');
    assertPaidBefore(order('cod', false, 0), 'DELIVERED');
  });

  test('amounts must be real, positive numbers', () => {
    assert.equal(readAmount(10.005, 'x'), 10.01);
    assert.equal(readAmount(0, 'x', { zero: true }), 0);
    for (const bad of ['10', NaN, Infinity, -1, 0, 1e9, null]) assert.throws(() => readAmount(bad, 'x'), status(400));
  });
});

describe('Role permissions', () => {
  test('only managers and the owner touch refunds, cancelling and approvals', () => {
    for (const permission of ['payments.refund', 'orders.cancel', 'shifts.manage', 'riders.assign', 'audit.view', 'expenses.manage', 'finance.view', 'day.close']) {
      const allowed = ['admin', 'manager', 'cashier', 'chef', 'rider', 'customer'].filter((role) => can({ role }, permission));
      assert.deepEqual(allowed, ['admin', 'manager'], permission);
    }
  });

  test('no role holds an owner-only permission, and strangers hold none', () => {
    for (const list of Object.values(ROLE_PERMISSIONS)) assert.ok(!list.includes('owner') && !list.includes('*'));
    assert.deepEqual([permissionsOf({ role: 'admin' }), permissionsOf({ role: 'customer' }), permissionsOf(null)], [['*'], [], []]);
    assert.equal(can(null, 'orders.view'), false);
  });

  test('a manager invites only roles below their own', () => {
    const invited = ['Chef', 'Rider', 'Cashier', 'Manager', 'Admin'].filter((role) => mayInvite({ role: 'manager' }, role));
    assert.deepEqual(invited, ['Chef', 'Rider', 'Cashier']);
    assert.equal(mayInvite({ role: 'cashier' }, 'Chef'), false);
  });
});
