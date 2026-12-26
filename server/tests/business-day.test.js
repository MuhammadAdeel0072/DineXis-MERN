// The restaurant decides when its day starts and what it charges.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, cook, deliver, person } = require('./helpers/restaurant');
const { businessDate, dayStart } = require('../services/businessDay');

const FIGURES = ['deliveryFee', 'freeDeliveryAbove', 'taxRatePercent', 'businessDayStartHour'];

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
    await save({ freeDeliveryAbove: 0, taxRatePercent: 16, businessDayStartHour: 5 });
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
});
