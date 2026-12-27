// The restaurant decides when its day starts and what it charges.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, deliver, person } = require('./helpers/restaurant');
const { businessDate, dayStart } = require('../services/businessDay');

const FIGURES = ['deliveryFee', 'freeDeliveryAbove', 'taxRatePercent', 'businessDayStartHour', 'reservationMinutes', 'reservationAdvance'];

describe('Business settings', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });
  const save = (body) => ok(as(place.admin, 'PUT', '/api/settings', body));
  const unconfirmed = async () => (await ok(as(place.admin, 'GET', '/api/settings/unconfirmed'))).unconfirmed;
  // A start hour that differs from midnight and has already passed today, if there is one.
  const startTheDayLate = async () => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    const settings = { timezone: 'Asia/Karachi', businessDayStartHour: Math.max(1, Math.min(12, hour)) };
    await save(settings);
    return dayStart(businessDate(new Date(), settings), settings);
  };

  test('figures nobody has decided are listed until an owner saves them', async () => {
    assert.deepEqual(await unconfirmed(), FIGURES);
    await save({ deliveryFee: 5 }); // the same number, now decided
    assert.deepEqual(await unconfirmed(), FIGURES.slice(1));
    await save({ freeDeliveryAbove: 0, taxRatePercent: 16, businessDayStartHour: 5, reservationMinutes: 90, reservationAdvance: 0 });
    assert.deepEqual(await unconfirmed(), []);
    assert.equal('confirmed' in (await ok(as(null, 'GET', '/api/settings'))), false);
  });

  test('only an administrator sees what is undecided', async () => {
    assert.equal(await status(as(await person('manager'), 'GET', '/api/settings/unconfirmed')), 403);
    assert.equal(await status(as(null, 'GET', '/api/settings/unconfirmed')), 401);
  });

  test('the apps are told which business day it is', async () => {
    const start = await startTheDayLate();
    const settings = await ok(as(null, 'GET', '/api/settings'));
    assert.equal(settings.businessDate, businessDate(start, settings));
  });

  test('a rider\'s day, the kitchen\'s day and the dashboard start at the same hour', async () => {
    const Order = require('../models/Order');
    const Payment = require('../models/Payment');
    const orders = [await place.order(), await place.order()];
    for (const order of orders) { await cook(place, order._id); await deliver(place, order._id); }
    const start = await startTheDayLate();
    for (const [i, at] of [new Date(start - 60000), new Date(+start + 1000)].entries()) {
      await Order.collection.updateOne({ orderNumber: orders[i].orderNumber }, { $set: { deliveredAt: at, createdAt: at } });
      await Payment.updateOne({ order: orders[i]._id }, { $set: { paidAt: at } });
    }
    assert.equal((await ok(as(place.rider, 'GET', '/api/rider/stats'))).completedToday, 1);
    assert.equal((await ok(as(place.chef, 'GET', '/api/chef/stats'))).totalToday, 1);
    const { ordersToday, salesToday } = await ok(as(place.admin, 'GET', '/api/admin/stats'));
    assert.deepEqual([ordersToday, salesToday], [1, orders[1].totalPrice]);
    const day = businessDate(start, { timezone: 'Asia/Karachi', businessDayStartHour: 0 });
    assert.equal((await ok(as(place.admin, 'GET', `/api/reports/sales?date=${day}`))).totalSales, orders[1].totalPrice);
  });

  describe('attendance', () => {
    const Staff = require('../models/Staff');
    const HOUR = 3600 * 1000;
    let member;
    beforeEach(async () => {
      const { email } = await require('../models/User').findById(place.chef.id);
      await Staff.deleteMany({});
      member = await Staff.create({ name: 'Cook', email, phone: '03001234567', role: 'Chef', status: 'Active' });
    });
    const mark = (date) => as(place.admin, 'POST', '/api/staff/attendance/bulk', { date, records: [{ staffId: member._id, status: 'Present' }] });
    const reported = async (day) => (await ok(as(place.admin, 'GET', `/api/reports/staff?startDate=${day}&endDate=${day}`)))
      .find((s) => s.id === String(place.chef.id)).attendance.Present;

    test('today is the restaurant\'s day, not the server\'s', async () => {
      // These two are 25 hours apart, so one always has another date than the server.
      const local = businessDate(new Date(), { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, businessDayStartHour: 0 });
      const settings = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'].map((timezone) => ({ timezone, businessDayStartHour: 0 }))
        .find((s) => businessDate(new Date(), s) !== local);
      await require('../models/BusinessSettings').updateOne({}, { $set: settings }, { upsert: true });
      const today = businessDate(new Date(), settings);
      await ok(mark(today));
      const stats = await ok(as(place.admin, 'GET', '/api/staff/dashboard/stats'));
      assert.equal(stats.presentToday, 1);
      assert.equal(stats.attendanceOverview.length, 7);
      assert.equal(stats.attendanceOverview.at(-1).present, 1);
      assert.equal(stats.attendanceOverview.at(-1).day, new Date(today).toUTCString().slice(0, 3));
    });

    test('a report counts it on its own day when the day starts late', async () => {
      await save({ timezone: 'Asia/Karachi', businessDayStartHour: 12 });
      await ok(mark('2026-12-10'));
      assert.deepEqual([await reported('2026-12-09'), await reported('2026-12-10'), await reported('2026-12-11')], [0, 1, 0]);
    });

    test('records saved by a server in Pakistan or in UTC keep their day and stay locked', async () => {
      for (const saved of [Date.parse('2026-12-10T00:00:00Z'), Date.parse('2026-12-10T00:00:00Z') - 5 * HOUR]) {
        await Staff.updateOne({ _id: member._id }, { $set: { attendance: [{ date: new Date(saved), status: 'Present' }] } });
        assert.deepEqual([await reported('2026-12-09'), await reported('2026-12-10')], [0, 1]);
        assert.equal(await status(mark('2026-12-10')), 400);
      }
    });

    test('a date that is not a date is refused', async () => {
      assert.equal(await status(mark('soon')), 400);
      assert.equal(await status(as(place.admin, 'POST', `/api/staff/${member._id}/attendance`, { status: 'Present' })), 400);
    });
  });
});
