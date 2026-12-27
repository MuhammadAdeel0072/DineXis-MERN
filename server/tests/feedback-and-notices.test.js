// What customers tell the restaurant, and what the restaurant tells them.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, TRANSFER, open, as, ok, status, load, person, cook, deliver, tally, mail, outbox } = require('./helpers/restaurant');

const until = async (check) => {
  for (let i = 0; i < 100; i += 1) { if (await check()) return; await new Promise((r) => { setTimeout(r, 30); }); }
  assert.ok(await check(), String(check));
};

describe('feedback', { skip: real ? false : skipNote }, () => {
  let place;
  let done;
  beforeEach(async () => {
    place = await open();
    done = await place.order({ orderType: 'pickup' });
    await cook(place, done._id);
    await require('../models/Order').updateOne({ _id: done._id }, { $set: { status: 'DELIVERED', deliveredAt: new Date() } });
  });
  const review = (body = {}, by = place.customer) => as(by, 'POST', '/api/reviews', { orderId: done._id, rating: 5, comment: 'Lovely', ...body });

  test('one review for each delivered order of one\'s own', async () => {
    const other = await person('customer', 'other');
    assert.equal(await status(review({}, other)), 404);
    assert.equal(await status(review({}, null)), 401);
    const open = await place.order();
    assert.equal(await status(review({ orderId: open._id })), 409);
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: '5' }, { orderId: undefined }, { orderId: { $ne: null } }, { comment: 7 }, { mayPublish: 'yes' }]) assert.equal(await status(review(bad)), 400, JSON.stringify(bad));
    assert.deepEqual(tally(await Promise.all([review(), review(), review()])), { 201: 1, 409: 2 });
    const tracked = await ok(as(place.customer, 'GET', `/api/orders/${done._id}`));
    assert.equal(tracked.canReview, false);
    assert.deepEqual([tracked.review.rating, tracked.review.comment], [5, 'Lovely']);
  });

  test('feedback is private until both the guest and the restaurant agree', async () => {
    const manager = await person('manager', 'boss');
    const cashier = await person('cashier');
    const shown = () => ok(as(null, 'GET', '/api/reviews'));
    const { _id } = await ok(review({ comment: '' }));
    assert.deepEqual(await shown(), []);
    assert.equal(await status(as(cashier, 'GET', '/api/reviews/all')), 403);
    assert.equal(await status(as(place.customer, 'GET', '/api/reviews/all')), 403);
    const list = await ok(as(manager, 'GET', '/api/reviews/all'));
    assert.deepEqual([list.total, list.average, list.counts['5'], list.reviews[0].orderNumber], [1, 5, 1, done.orderNumber]);
    assert.equal(await status(as(manager, 'PUT', `/api/reviews/${_id}`, { status: 'published' })), 409, 'the guest did not agree');

    const second = await place.order({ orderType: 'pickup' });
    await require('../models/Order').updateOne({ _id: second._id }, { $set: { status: 'DELIVERED' } });
    const agreed = await ok(review({ orderId: second._id, rating: 3, comment: 'Slow', mayPublish: true }));
    assert.deepEqual(await shown(), []);
    await ok(as(manager, 'PUT', `/api/reviews/${agreed._id}`, { status: 'published' }));
    const [published] = await shown();
    assert.deepEqual(Object.keys(published).sort(), ['_id', 'comment', 'createdAt', 'name', 'rating', 'reply']);
    assert.equal(published.name, 'customer');
    await ok(as(manager, 'PUT', `/api/reviews/${agreed._id}`, { status: 'archived' }));
    assert.deepEqual(await shown(), []);
    assert.equal(await status(as(cashier, 'PUT', `/api/reviews/${agreed._id}`, { status: 'published' })), 403);
  });

  test('the restaurant answers and the guest hears about it once', async () => {
    const { _id } = await ok(review({ rating: 2, comment: 'Cold' }));
    const answer = () => as(place.admin, 'PUT', `/api/reviews/${_id}`, { reply: 'Sorry, we will call you.' });
    await ok(answer());
    await ok(answer());
    assert.equal((await ok(as(place.customer, 'GET', `/api/orders/${done._id}`))).review.reply, 'Sorry, we will call you.');
    const { notifications } = await ok(as(place.customer, 'GET', '/api/notifications'));
    assert.equal(notifications.filter((n) => n.kind === 'reply').length, 1);
    const low = await ok(as(place.admin, 'GET', '/api/reviews/all?rating=2'));
    assert.equal(low.reviews.length, 1);
    assert.equal((await ok(as(place.admin, 'GET', '/api/reviews/all?rating=5'))).reviews.length, 0);
  });
});

describe('notifications', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => { place = await open(); });
  const mine = (by = place.customer) => ok(as(by, 'GET', '/api/notifications'));
  const kinds = async (by) => (await mine(by)).notifications.map((n) => n.kind).reverse();
  const emails = () => outbox.filter((m) => m.to === place.customer.email).map((m) => m.subject);

  test('from the order to the door, each step once', async () => {
    const order = await place.order({ requestId: 'tap' });
    await place.tryOrder({ requestId: 'tap' });
    await cook(place, order._id);
    await ok(as(place.chef, 'PUT', `/api/orders/${order._id}/ready`));
    await deliver(place, order._id);
    assert.deepEqual(await kinds(), ['placed', 'cooking', 'on_the_way', 'arrived', 'delivered']);
    const [last] = (await mine()).notifications;
    assert.equal(last.order, order._id);
    assert.match(`${last.title} ${last.body}`, new RegExp(order.orderNumber));
    await until(() => emails().length === 3);
    assert.ok(emails().every((subject) => subject.includes(order.orderNumber)), emails().join());
    const confirmation = outbox.find((m) => m.to === place.customer.email);
    assert.match(confirmation.html, /Karahi/);
    assert.match(confirmation.html, /500/);
  });

  test('collecting, cancelling and a missing transfer', async () => {
    const pickup = await place.order({ orderType: 'pickup' });
    await cook(place, pickup._id);
    assert.deepEqual(await kinds(), ['placed', 'cooking', 'ready']);
    const other = await person('customer', 'other');
    const cancelled = await place.order({}, other);
    await ok(as(place.admin, 'POST', `/api/orders/${cancelled._id}/cancel`, { reason: 'Out of <b>gas</b>' }));
    assert.deepEqual(await kinds(other), ['placed', 'cancelled']);
    assert.match((await mine(other)).notifications[0].body, /gas/);
    await until(() => outbox.some((m) => m.to === other.email && /gas/.test(m.html)));
    assert.ok(!outbox.some((m) => /<b>gas/.test(m.html)), 'text in an email is only text');

    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
    const third = await person('customer', 'third');
    const transfer = await place.order({ paymentMethod: TRANSFER, paymentReference: 'TRX-1' }, third);
    await ok(as(place.admin, 'POST', `/api/payments/orders/${transfer._id}/reject`, { reason: 'Not in our account' }));
    await ok(as(third, 'PUT', `/api/payments/orders/${transfer._id}/reference`, { reference: 'TRX-22' }));
    await ok(as(place.admin, 'POST', `/api/payments/orders/${transfer._id}/verify`));
    assert.deepEqual(await kinds(third), ['placed', 'payment_problem', 'payment_received']);
  });

  test('read marks and other people\'s notices', async () => {
    const other = await person('customer', 'other');
    await place.order();
    const { notifications: [notice], unread } = await mine();
    assert.equal(unread, 1);
    await ok(as(other, 'POST', '/api/notifications/read', { ids: [notice._id] }));
    assert.equal((await mine()).unread, 1);
    assert.deepEqual((await mine(other)).notifications, []);
    assert.equal(await status(as(null, 'GET', '/api/notifications')), 401);
    assert.equal(await status(as(place.customer, 'POST', '/api/notifications/read', { ids: [{ $ne: null }] })), 400);
    await ok(as(place.customer, 'POST', '/api/notifications/read', { ids: [notice._id] }));
    assert.equal((await mine()).unread, 0);
    await place.order();
    await ok(as(place.customer, 'POST', '/api/notifications/read', { all: true }));
    assert.equal((await mine()).unread, 0);
  });

  test('a customer may switch emails off; the app still tells them', async () => {
    await ok(as(place.customer, 'PUT', '/api/auth/profile', { emailUpdates: false }));
    assert.equal(await status(as(place.customer, 'PUT', '/api/auth/profile', { emailUpdates: 'no' })), 400);
    await place.order();
    assert.deepEqual(await kinds(), ['placed']);
    await new Promise((r) => { setTimeout(r, 200); });
    assert.deepEqual(emails(), []);
  });

  test('a mail server that is down never harms the order, and the email is tried again', async () => {
    const { sendEmails } = require('../services/notificationService');
    const Notification = require('../models/Notification');
    mail.working = false;
    await place.order();
    await until(async () => (await Notification.findOne().lean()).tries === 1);
    await until(async () => (await Notification.findOne().lean()).email === 'waiting');
    mail.working = true;
    await sendEmails(new Date(Date.now() + 10 * 60000));
    await until(() => emails().length === 1);
    await Promise.all([sendEmails(new Date(Date.now() + 20 * 60000)), sendEmails(new Date(Date.now() + 20 * 60000))]);
    assert.equal(emails().length, 1);
  });

  test('an order that fails to save tells nobody', async () => {
    const last = await place.product({ name: 'One', trackStock: true, countInStock: 1 });
    await place.order({ dish: last });
    const other = await person('customer', 'other');
    assert.ok(await status(place.tryOrder({ dish: last }, other)) >= 400);
    assert.deepEqual(await kinds(other), []);
  });

  test('an open app hears its own news only, without anything meant for staff', async () => {
    const { socket } = require('./helpers/restaurant');
    const other = await person('customer', 'other');
    const [mineLive, otherLive, guestLive] = await Promise.all([socket(place.customer.token), socket(other.token), socket()]);
    const order = await place.order();
    await cook(place, order._id);
    const told = () => mineLive.payloads.filter((p) => p.name === 'notification').map((p) => p.payload.kind);
    await until(() => told().length === 2);
    assert.deepEqual(told(), ['placed', 'cooking']);
    assert.ok(mineLive.events.includes('orderStatusUpdated'));
    assert.ok(!JSON.stringify(mineLive.payloads).includes(place.chef.id));
    for (const stranger of [otherLive, guestLive]) assert.ok(!JSON.stringify(stranger.payloads).includes(order.orderNumber));
    for (const live of [mineLive, otherLive, guestLive]) live.close();
  });

  test('a walk-in guest has nobody to tell', async () => {
    const cashier = await person('cashier');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    const sale = await ok(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 1 }], orderType: 'pickup', payment: { method: 'cash', tendered: 500 } }));
    assert.equal((await load(sale.order?._id || sale._id || sale.orderId)).source, 'counter');
    assert.equal(await require('../models/Notification').countDocuments(), 0);
  });
});
