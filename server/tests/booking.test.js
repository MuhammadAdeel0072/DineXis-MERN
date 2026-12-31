// Booking a table: who gets which one, when it is free, and what happens next.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { real, skipNote, as, open, ok, status, tally, person } = require('./helpers/restaurant');
const { isOpenAt } = require('../services/reservationRules');

describe('Opening hours', () => {
  const week = (fields) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day) => ({ day, isOpen: true, openTime: '17:00', closeTime: '02:00', ...fields }));
  test('an evening that passes midnight belongs to the day it began', () => {
    const closedOnMonday = week().map((d) => (d.day === 'Monday' ? { ...d, isOpen: false } : d));
    const open = (day, time) => isOpenAt(closedOnMonday, day, time);
    // 2026-03-01 is a Sunday
    assert.deepEqual([open('2026-03-01', '16:59'), open('2026-03-01', '17:00'), open('2026-03-02', '01:30'), open('2026-03-02', '19:00'), open('2026-03-03', '01:30')], [false, true, true, false, false]);
  });
});

describe('Booking', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let day; let two; let four;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    const { businessDate } = await ok(as(null, 'GET', '/api/settings'));
    day = new Date(Date.parse(`${businessDate}T00:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10);
    two = await ok(as(manager, 'POST', '/api/tables', { number: '1', seats: 2 }));
    four = await ok(as(manager, 'POST', '/api/tables', { number: '2', seats: 4 }));
  });
  const book = (time, guests, fields = {}, who = place.customer) => as(who, 'POST', '/api/reservations', { reservationDate: day, reservationTime: time, numberOfGuests: guests, phone: '0300-1112222', ...fields });
  const desk = (time, guests, fields = {}, who = cashier) => as(who, 'POST', '/api/reservations/desk', { reservationDate: day, reservationTime: time, numberOfGuests: guests, phone: '0300', guestName: 'Hina', ...fields });
  const free = async (time, guests) => ok(as(place.customer, 'GET', `/api/reservations/availability?date=${day}&time=${time}&guests=${guests}`));
  const change = (id, body, who = manager) => as(who, 'PUT', `/api/reservations/${id}/status`, body);
  const tables = async () => Object.fromEntries((await ok(as(cashier, 'GET', '/api/tables'))).tables.map((t) => [t.number, t]));

  describe('Availability', () => {
    test('a booking keeps the smallest table that fits, for the time the owner set', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { reservationMinutes: 90 }));
      const first = await ok(book('19:00', 2));
      assert.deepEqual([first.tableNumber, first.status, new Date(first.endsAt) - new Date(first.startsAt)], ['1', 'Pending', 90 * 60000]);
      assert.equal((await ok(book('19:00', 2))).tableNumber, '2');
      const full = await book('20:00', 2);
      assert.deepEqual([full.status, /no table/i.test(full.body.message)], [409, true]);
      assert.equal((await ok(book('20:30', 2))).tableNumber, '1', 'the first one has ended');
    });

    test('guests can see whether a time is free, and which other times are', async () => {
      await ok(book('19:00', 4));
      const seen = await free('19:30', 4);
      assert.equal(seen.available, false);
      assert.ok(seen.times.includes('21:00') && !seen.times.includes('20:30'), JSON.stringify(seen.times));
      assert.equal((await free('21:00', 4)).available, true);
      assert.deepEqual([(await free('19:00', 5)).available, (await free('19:00', 5)).times], [false, []]);
    });

    test('the last table is booked once, however many ask at the same moment', async () => {
      const all = await Promise.all(Array.from({ length: 6 }, () => book('19:00', 4)));
      assert.deepEqual(tally(all), { 201: 1, 409: 5 });
    });

    test('a double tap books once', async () => {
      const all = await Promise.all([1, 2, 3].map(() => book('19:00', 2, { requestId: 'tap' })));
      assert.equal(new Set(all.map((r) => r.body._id)).size, 1);
      assert.equal((await ok(as(place.customer, 'GET', '/api/reservations/my'))).length, 1);
    });

    test('times outside the opening hours are refused, once the owner has set them', async () => {
      const hours = await ok(as(null, 'GET', '/api/schedule'));
      await ok(book('10:00', 2), 'hours nobody has set are only placeholders');
      await ok(as(place.admin, 'PUT', '/api/schedule', { weeklySchedule: hours.map((d) => ({ ...d, isOpen: true, openTime: '18:00', closeTime: '23:00' })) }));
      assert.equal(await status(book('10:00', 2)), 409);
      assert.equal((await free('10:00', 2)).available, false);
      await ok(book('18:00', 4));
    });

    test('without tables every request is taken, as before', async () => {
      await ok(as(manager, 'DELETE', `/api/tables/${two._id}`));
      await ok(as(manager, 'DELETE', `/api/tables/${four._id}`));
      const { tableNumber } = await ok(book('19:00', 30));
      assert.equal(tableNumber, undefined);
    });

    test('wrong dates, times and guests are refused', async () => {
      for (const [time, guests, fields] of [['7 pm', 2], ['25:00', 2], ['19:00', 0], ['19:00', 51], ['19:00', 1.5], ['19:00', 2, { phone: ' ' }], ['19:00', 2, { reservationDate: '2020-01-01' }], ['19:00', 2, { reservationDate: '2099-01-01' }]]) {
        assert.equal(await status(book(time, guests, fields)), 400, JSON.stringify([time, guests, fields]));
      }
    });
  });

  describe('Cancelling', () => {
    test('a guest cancels their own booking, and the table is free again', async () => {
      const { _id } = await ok(book('19:00', 4));
      const cancel = (who) => as(who, 'POST', `/api/reservations/${_id}/cancel`, { reason: 'Change of plan' });
      assert.equal(await status(cancel(await person('customer', 'other'))), 404);
      const cancelled = await ok(cancel(place.customer));
      assert.deepEqual([cancelled.status, cancelled.cancelReason, cancelled.history.map((h) => h.status)], ['Cancelled', 'Change of plan', ['Pending', 'Cancelled']]);
      assert.equal(await status(cancel(place.customer)), 409);
      await ok(book('19:00', 4));
    });

    test('no reason is needed, nor a body', async () => {
      const { _id } = await ok(book('19:00', 4));
      assert.equal((await ok(as(place.customer, 'POST', `/api/reservations/${_id}/cancel`, null))).status, 'Cancelled');
    });

    test('a finished booking is not changed again', async () => {
      const { _id } = await ok(book('19:00', 4));
      await ok(change(_id, { status: 'Cancelled' }));
      assert.equal(await status(change(_id, { status: 'Confirmed' })), 409);
      assert.equal(await status(change(_id, { status: 'Somewhere' })), 400);
    });
  });

  describe('At the restaurant', () => {
    test('staff take a booking by phone, and choose the table', async () => {
      const made = await ok(desk('19:00', 2, { tableId: four._id }));
      assert.deepEqual([made.status, made.guestName, made.tableNumber, made.source, made.advanceAmount], ['Confirmed', 'Hina', '2', 'staff', 0]);
      assert.equal(await status(desk('20:00', 2, { tableId: four._id })), 409);
      assert.equal(await status(desk('20:00', 2, { guestName: '' })), 400);
      assert.equal(await status(desk('19:00', 2, {}, place.customer)), 403);
      const [listed] = await ok(as(cashier, 'GET', '/api/reservations'));
      assert.equal(listed.guestName, 'Hina');
    });

    test('a booking moves to another free table', async () => {
      const a = await ok(desk('19:00', 2));
      const b = await ok(desk('19:00', 2));
      const move = (id, table) => as(cashier, 'PUT', `/api/reservations/${id}/table`, { tableId: table._id });
      assert.equal(await status(move(a._id, four)), 409);
      await ok(change(b._id, { status: 'Cancelled' }));
      assert.equal((await ok(move(a._id, four))).tableNumber, '2');
      assert.equal(await status(as(manager, 'DELETE', `/api/tables/${four._id}`)), 409, 'it is booked');
    });

    test('seated guests order on their table, and the booking ends with the bill', async () => {
      const { _id } = await ok(desk('19:00', 4));
      await ok(change(_id, { status: 'Seated' }, cashier));
      assert.deepEqual([(await tables())['2'].state, (await tables())['2'].reservation.name], ['occupied', 'Hina']);
      const { order } = await ok(as(cashier, 'POST', `/api/tables/${four._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
      assert.equal(order.reservation, _id);
      await ok(as(place.chef, 'PUT', `/api/orders/${order._id}/ready`));
      await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
      await ok(as(cashier, 'POST', `/api/pos/orders/${order._id}/pay`, { method: 'cash' }));
      await ok(as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' }));
      const [done] = await ok(as(cashier, 'GET', '/api/reservations'));
      assert.deepEqual([done.status, done.history.map((h) => h.status), (await tables())['2'].state], ['Completed', ['Confirmed', 'Seated', 'Completed'], 'free']);
    });

    test('guests cannot be seated at a table that is taken', async () => {
      const { _id } = await ok(desk('19:00', 4));
      await ok(as(cashier, 'POST', `/api/tables/${four._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
      assert.equal(await status(change(_id, { status: 'Seated' }, cashier)), 409);
      assert.equal(await status(change(_id, { status: 'No-show' }, cashier)), 409, 'their time has not come');
    });

    test('the advance follows the setting, and only those who check payments mark it paid', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { reservationAdvance: 750 }));
      const { _id, advanceAmount } = await ok(book('19:00', 2, { advanceAmount: 1 }));
      assert.equal(advanceAmount, 750);
      assert.equal(await status(change(_id, { paymentStatus: 'Paid' }, place.chef)), 401);
      assert.equal((await ok(change(_id, { paymentStatus: 'Paid' }, cashier))).paymentStatus, 'Paid');
    });

    test('without an account for the advance, a table can still be booked, and the advance is paid there', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { reservationAdvance: 750 }));
      const made = await ok(book('19:00', 2, { paymentMethod: 'EasyPaisa', paymentReference: 'INVENTED', advanceAmount: 0, paymentStatus: 'Paid' }));
      assert.deepEqual([made.advanceAmount, made.paymentMethod, made.paymentReference, made.paymentStatus, made.status], [750, 'At restaurant', undefined, 'Pending', 'Pending']);
      assert.equal((await ok(change(made._id, { paymentStatus: 'Paid' }, cashier))).paymentStatus, 'Paid');
    });

    test('with an account, the advance has to be sent to one that exists', async () => {
      await mongoose.model('PaymentConfig').create({ easypaisaNumber: '03451234567' });
      const said = async (fields) => { const { status: code, body } = await book('19:00', 2, fields); return [code, body.message]; };
      assert.match(String(await said({})), /^400,Send the advance of Rs\. 1000 first/);
      assert.match(String(await said({ paymentMethod: 'JazzCash', paymentReference: 'A-1' })), /^400,JazzCash is not available/);
      assert.match(String(await said({ paymentMethod: 'At restaurant' })), /^400,Invalid payment method/);
      assert.match(String(await said({ paymentMethod: 'EasyPaisa', paymentReference: ' ' })), /^400,Enter the transaction reference/);
      const made = await ok(book('19:00', 2, { paymentMethod: 'EasyPaisa', paymentReference: 'ADV-1' }));
      assert.deepEqual([made.advanceAmount, made.paymentMethod, made.paymentReference, made.paymentStatus], [1000, 'EasyPaisa', 'ADV-1', 'Pending']);
    });

    test('without an advance, nothing is asked', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { reservationAdvance: 0 }));
      await mongoose.model('PaymentConfig').create({ easypaisaNumber: '03451234567' });
      const made = await ok(book('19:00', 2));
      assert.deepEqual([made.advanceAmount, made.paymentMethod], [0, undefined]);
    });

    test('bookings can be found by day, state and name', async () => {
      await ok(desk('19:00', 2, { guestName: 'Asma' }));
      const b = await ok(desk('19:00', 4, { guestName: 'Bilal' }));
      await ok(change(b._id, { status: 'Cancelled' }));
      const names = async (query) => (await ok(as(cashier, 'GET', `/api/reservations?${query}`))).map((r) => r.guestName);
      assert.deepEqual([await names(`from=${day}&to=${day}&status=Confirmed`), await names('search=bil'), await names('from=2099-01-01')], [['Asma'], ['Bilal'], []]);
    });
  });
});
