// Where the restaurant delivers, what it costs there, and what a customer is
// charged. No figure here is a default: zones exist only once the owner adds one.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, open, as, ok, status, load, person } = require('./helpers/restaurant');

describe('delivery zones', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });

  const GULBERG = { name: 'Near', areas: ['Gulberg', 'Garden Town'], fee: 120, minOrder: 400, freeAbove: 2000 };
  const add = (body = {}, by = place.admin) => as(by, 'POST', '/api/zones', { ...GULBERG, ...body });
  const to = (area, extra = {}) => ({ shippingAddress: { phoneNumber: '03001112222', address: 'House 1', area }, ...extra });
  const quote = (body = {}, by = place.customer) => as(by, 'POST', '/api/orders/quote', { orderItems: [{ product: String(place.dish._id), qty: 1 }], paymentMethod: 'cod', ...body });

  test('without zones the one delivery fee applies everywhere', async () => {
    assert.deepEqual(await ok(as(null, 'GET', '/api/zones')), { zones: [] });
    const order = await place.order({ qty: 1 });
    assert.equal(order.shippingPrice, 0); // over the free delivery limit
    await ok(as(place.admin, 'PUT', '/api/settings', { deliveryFee: 90, freeDeliveryAbove: 0 }));
    assert.equal((await place.order()).totalPrice, 590);
  });

  test('the fee of the customer\'s area is charged, whatever the browser sends', async () => {
    const zone = await ok(add());
    await ok(add({ name: 'Far', areas: ['Bahria Town'], fee: 300, minOrder: 0, freeAbove: null }));
    const order = await place.order(to(' gulberg ', { shippingPrice: 0, totalPrice: 1, deliveryZoneName: 'Free zone' }));
    assert.equal(order.shippingPrice, 120);
    assert.equal(order.totalPrice, 620);
    assert.equal(order.shippingAddress.area, 'Gulberg');
    assert.equal(order.deliveryZoneName, 'Near');
    assert.equal(String((await load(order._id)).deliveryZone), zone._id);
    assert.equal((await place.order(to('Bahria Town', { qty: 9 }))).shippingPrice, 300, 'no free delivery there');
    assert.equal((await place.order(to('Gulberg', { qty: 4 }))).shippingPrice, 120, 'free only above the limit');
    assert.equal((await place.order(to('Gulberg', { qty: 5 }))).shippingPrice, 0);
  });

  test('an area nobody delivers to, or none, is refused; pickup needs no area', async () => {
    await ok(add());
    for (const area of [undefined, '', 'Mars', { $ne: '' }, ['Gulberg']]) assert.equal(await status(place.tryOrder(to(area))), 400, JSON.stringify(area));
    const pickup = await place.order({ orderType: 'pickup' });
    assert.equal(pickup.shippingPrice, 0);
    assert.equal(pickup.deliveryZoneName, undefined);
  });

  test('the smallest order counts the food, without tax or delivery', async () => {
    await ok(add({ minOrder: 1000 }));
    const res = await place.tryOrder(to('Gulberg'));
    assert.equal(res.status, 400);
    assert.match(res.body.message, /1000/);
    assert.equal((await place.order(to('Gulberg', { qty: 2 }))).itemsPrice, 1000);
  });

  test('a zone can be switched off or have hours', async () => {
    const zone = await ok(add());
    const manager = await person('manager');
    const cashier = await person('cashier');
    assert.equal(await status(as(cashier, 'PATCH', `/api/zones/${zone._id}/active`, { isActive: false })), 403);
    await ok(as(manager, 'PATCH', `/api/zones/${zone._id}/active`, { isActive: false }));
    assert.equal(await status(place.tryOrder(to('Gulberg'))), 400);
    const [shown] = (await ok(as(null, 'GET', '/api/zones'))).zones;
    assert.equal(shown.isOpen, false);
    await ok(as(manager, 'PATCH', `/api/zones/${zone._id}/active`, { isActive: true }));

    const { localClock } = require('../services/businessDay');
    const { weekday } = localClock(new Date(), { timezone: 'Asia/Karachi', businessDayStartHour: 0 });
    // The day after tomorrow only, so midnight during the test cannot matter.
    await ok(as(place.admin, 'PUT', `/api/zones/${zone._id}`, { days: [(weekday + 2) % 7] }));
    assert.equal(await status(place.tryOrder(to('Gulberg'))), 400);
    await ok(as(place.admin, 'PUT', `/api/zones/${zone._id}`, { days: [] }));
    await place.order(to('Gulberg'));
  });

  test('only the owner decides areas and fees, and figures must make sense', async () => {
    const manager = await person('manager');
    for (const by of [manager, place.customer, place.chef, place.rider]) assert.equal(await status(add({}, by)), 403);
    assert.equal(await status(add({}, null)), 401);
    for (const bad of [{ name: '' }, { areas: [] }, { areas: 'Gulberg' }, { areas: ['A', 'a '] }, { areas: [{}] }, { fee: undefined }, { fee: '' }, { fee: -1 }, { fee: '10' }, { fee: 1e9 }, { minOrder: -5 }, { freeAbove: -1 }, { days: [7] }, { from: '25:00', to: '26:00' }, { from: '10:00' }]) {
      assert.equal(await status(add(bad)), 400, JSON.stringify(bad));
    }
    const zone = await ok(add());
    assert.equal(await status(add({ areas: ['Model Town'] })), 409, 'the same name');
    assert.equal(await status(add({ name: 'Other', areas: ['garden town'] })), 409, 'an area in two zones');
    assert.equal(await status(as(manager, 'PUT', `/api/zones/${zone._id}`, { fee: 1 })), 403);
    assert.equal(await status(as(manager, 'DELETE', `/api/zones/${zone._id}`)), 403);
    assert.equal((await ok(as(manager, 'GET', '/api/zones/all'))).zones.length, 1);
    assert.equal(await status(as(place.customer, 'GET', '/api/zones/all')), 403);
    await ok(as(place.admin, 'PUT', `/api/zones/${zone._id}`, { fee: 150 }));
    const { entries } = await ok(as(place.admin, 'GET', '/api/audit'));
    assert.ok(entries.some((e) => e.action === 'zone.changed' && /120.*150/.test(e.summary)), JSON.stringify(entries.map((e) => e.summary)));
    await ok(as(place.admin, 'DELETE', `/api/zones/${zone._id}`));
    assert.equal((await place.order()).shippingPrice, 0, 'the one fee applies again');
  });

  test('visitors see areas and fees, nothing else', async () => {
    await ok(add());
    const [zone] = (await ok(as(null, 'GET', '/api/zones'))).zones;
    assert.deepEqual(Object.keys(zone).sort(), ['_id', 'areas', 'fee', 'freeAbove', 'hours', 'isOpen', 'minOrder', 'name']);
  });

  test('a quote is what the order will cost', async () => {
    await ok(add());
    await ok(as(place.admin, 'POST', '/api/settings/taxes', { from: (await ok(as(null, 'GET', '/api/settings'))).businessDate, rates: { cash: 10, EasyPaisa: 5, JazzCash: 5, Bank: 5 }, note: 'test' }));
    const cost = await ok(quote({ area: 'Gulberg' }));
    assert.deepEqual([cost.itemsPrice, cost.taxPrice, cost.shippingPrice, cost.totalPrice, cost.problem], [500, 50, 120, 670, undefined]);
    assert.equal(cost.items[0].price, 500);
    assert.equal((await place.order(to('Gulberg'))).totalPrice, 670);
    assert.equal((await ok(quote({ area: 'Gulberg', paymentMethod: 'Bank' }))).totalPrice, 645);
    const nowhere = await ok(quote({}));
    assert.equal(nowhere.shippingPrice, null);
    assert.equal(nowhere.totalPrice, null);
    assert.ok(nowhere.problem);
    assert.equal((await ok(quote({ orderType: 'pickup' }))).totalPrice, 550);
    assert.equal(await status(quote({}, null)), 401);
  });

  test('a price that changed is shown before anyone is charged', async () => {
    const zone = await ok(add());
    const { totalPrice } = await ok(quote({ area: 'Gulberg' }));
    await ok(as(place.admin, 'PUT', `/api/zones/${zone._id}`, { fee: 200 }));
    const res = await place.tryOrder(to('Gulberg', { expectedTotal: totalPrice }));
    assert.equal(res.status, 409);
    assert.match(res.body.message, /700/);
    assert.equal(await require('../models/Order').countDocuments(), 0);
    assert.equal((await place.order(to('Gulberg', { expectedTotal: 700 }))).totalPrice, 700);
    assert.equal(await status(place.tryOrder(to('Gulberg', { expectedTotal: '700' }))), 400);
  });
});
