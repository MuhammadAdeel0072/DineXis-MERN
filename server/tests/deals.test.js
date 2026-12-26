// A promotion counts only between its dates, whatever a client sends.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status } = require('./helpers/restaurant');
const { dealState } = require('../services/dealRules');

const HOUR = 3600 * 1000;
const settings = { timezone: 'Asia/Karachi', businessDayStartHour: 5 };

describe('Deal dates', () => {
  const at = (now, deal) => dealState({ isActive: true, ...deal }, new Date(now), settings);
  const day = (text) => new Date(text); // a date picker sends 2026-01-31, stored as midnight UTC

  test('chosen days cover the whole business day, including the late night', () => {
    const deal = { startDate: day('2026-01-30'), endDate: day('2026-01-31') };
    assert.equal(at('2026-01-30T04:59:59+05:00', deal), 'scheduled');
    assert.equal(at('2026-01-30T05:00:00+05:00', deal), 'live');
    assert.equal(at('2026-02-01T04:59:59+05:00', deal), 'live');
    assert.equal(at('2026-02-01T05:00:00+05:00', deal), 'ended');
  });

  test('exact times start on the moment and are over on the moment', () => {
    const deal = { startDate: new Date('2026-01-30T10:00:00Z'), endDate: new Date('2026-01-30T12:00:00Z') };
    assert.equal(at('2026-01-30T09:59:59.999Z', deal), 'scheduled');
    assert.equal(at('2026-01-30T10:00:00.000Z', deal), 'live');
    assert.equal(at('2026-01-30T11:59:59.999Z', deal), 'live');
    assert.equal(at('2026-01-30T12:00:00.000Z', deal), 'ended');
  });

  test('no end date never ends, and switched off is off whatever the dates', () => {
    assert.equal(at('2036-01-01T00:00:00Z', { startDate: day('2026-01-01') }), 'live');
    assert.equal(at('2036-01-01T00:00:00Z', {}), 'live');
    assert.equal(at('2026-01-01T12:00:00Z', { isActive: false }), 'off');
  });
});

describe('Deals', { skip: real ? false : skipNote }, () => {
  let place; let Deal;
  beforeEach(async () => { place = await open(); Deal = require('../models/Deal'); });
  const deal = (fields) => Deal.create({ title: 'Half price', discountPercentage: 50, productId: place.dish._id, ...fields });
  const ago = (hours) => new Date(Date.now() - hours * HOUR + 1234);
  const price = async () => (await place.order()).orderItems[0].price;

  test('only a deal that is running now lowers the price', async () => {
    await deal({ startDate: ago(48), endDate: ago(1) });
    assert.equal(await price(), 500, 'ended');
    await deal({ startDate: ago(-1) });
    assert.equal(await price(), 500, 'not started');
    await deal({ isActive: false });
    assert.equal(await price(), 500, 'switched off');
    await deal({ startDate: ago(1), endDate: ago(-1), discountPercentage: 10 });
    assert.equal(await price(), 450, 'the running one applies, though older ones match too');
  });

  test('a client cannot bring back an ended deal by naming it or its price', async () => {
    const ended = await deal({ startDate: ago(48), endDate: ago(1) });
    const order = await place.order({
      items: [{ product: String(place.dish._id), qty: 1, price: 250, deal: String(ended._id), discountPercentage: 50 }], deal: String(ended._id), totalPrice: 250,
    });
    assert.equal(order.itemsPrice, 500);
  });

  test('the counter follows the same dates', async () => {
    await deal({ startDate: ago(48), endDate: ago(1) });
    const quote = await ok(as(place.admin, 'POST', '/api/pos/quote', { orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
    assert.equal(quote.itemsPrice, 500);
  });

  test('customers are shown running deals only; staff see the state of each', async () => {
    await deal({ title: 'ended', startDate: ago(48), endDate: ago(1) });
    await deal({ title: 'later', startDate: ago(-1) });
    await deal({ title: 'now' });
    const names = (list) => list.map((d) => d.title);
    assert.deepEqual(names(await ok(as(null, 'GET', '/api/deals?isActive=true'))), ['now']);
    const all = await ok(as(place.admin, 'GET', '/api/deals'));
    assert.deepEqual(all.map((d) => [d.title, d.state]), [['ended', 'ended'], ['later', 'scheduled'], ['now', 'live']]);
  });

  test('impossible dates are refused when saving, also when only one is sent', async () => {
    const make = (fields) => as(place.admin, 'POST', '/api/deals', { title: 'x', discountPercentage: 5, productId: String(place.dish._id), ...fields });
    assert.equal(await status(make({ startDate: '2026-02-02', endDate: '2026-02-01' })), 400);
    assert.equal(await status(make({ endDate: 'soon' })), 400);
    assert.equal(await status(make({ startDate: 'soon' })), 400);
    const saved = await ok(make({ startDate: '2026-02-01', endDate: '2026-02-01' })); // one day
    const edit = (body) => as(place.admin, 'PUT', `/api/deals/${saved._id}`, body);
    assert.equal(await status(edit({ endDate: '2026-01-31' })), 400);
    assert.equal(await status(edit({ startDate: '2026-02-02' })), 400);
    assert.equal((await ok(edit({ endDate: '' }))).endDate, null);
  });
});
