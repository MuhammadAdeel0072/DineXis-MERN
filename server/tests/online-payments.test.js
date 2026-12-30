// Phase 8C: paying online through Safepay. Only what the provider itself says
// decides that an order is paid.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, person, cook, deliver, request, outside, work, jobs, useSafepay, enable, mongoose } = require('./helpers/integrations');

describe('Paying online', { skip: real ? false : skipNote }, () => {
  let place; let saved;
  before(() => outside.connect());
  after(() => outside.disconnect());
  beforeEach(async () => { place = await open(); outside.reset(); saved = await useSafepay(place); outside.requests = []; });
  const online = (fields = {}, by = place.customer) => place.order({ paymentMethod: 'Online', ...fields }, by);
  const start = (order, who = place.customer) => as(who, 'POST', `/api/online/orders/${order._id}`);
  const state = async (order, who = place.customer) => (await ok(as(who, 'GET', `/api/online/orders/${order._id}`))).state;
  const send = (tracker, options = {}) => {
    const { body, headers } = outside.message(tracker, options);
    return request('POST', '/api/webhooks/safepay', { body: JSON.parse(body), headers: { ...headers, ...options.headers } });
  };
  const attempts = () => mongoose.connection.db.collection('onlinepayments').find().sort({ _id: 1 }).toArray();
  const payments = () => mongoose.connection.db.collection('payments').find().toArray();
  const last = () => [...outside.trackers.keys()].at(-1);
  const paidOrder = async (fields) => {
    const order = await online(fields);
    await ok(start(order));
    outside.pay(last());
    assert.equal(await state(order), 'paid');
    return order;
  };
  const refund = (order, body, who) => as(who || place.admin, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'online', ...body });
  // The day's cut-off is past, so the refund is sent.
  const DAY = 26 * 3600000;

  test('the customer pays on the provider’s page and the kitchen hears of it only then', async () => {
    const order = await online();
    const kitchen = async () => (await ok(as(place.chef, 'GET', '/api/chef/orders'))).length;
    assert.deepEqual([(await load(order._id)).isPaid, await kitchen()], [false, 0]);
    assert.equal(await status(as(place.chef, 'PUT', `/api/orders/${order._id}/start`)), 409, 'nobody cooks an unpaid order');
    const { url } = await ok(start(order));
    const page = new URL(url);
    assert.deepEqual([page.searchParams.get('tracker'), page.searchParams.get('environment'), page.searchParams.get('redirect_url')], [last(), 'production', `http://shop.example.test/order-success?id=${order._id}`]);
    assert.equal(url.includes(outside.KEYS.safepay.secretKey), false);
    assert.equal(await state(order), 'open');
    outside.pay(last());
    await mongoose.connection.db.collection('onlinepayments').updateMany({}, { $unset: { checkedAt: 1 } });
    assert.equal(await state(order), 'paid');
    const now = await load(order._id);
    assert.deepEqual([now.isPaid, now.paymentStatus, now.paidAmount, Boolean(now.receiptNumber), await kitchen()], [true, 'verified', order.totalPrice, true, 1]);
    const [payment] = await payments();
    assert.deepEqual([payment.method, payment.status, payment.reference], ['Online', 'verified', last()]);
    await cook(place, order._id);
    await deliver(place, order._id);
  });

  test('messages: a wrong signature is refused, a repeated one counts once, and none is believed by itself', async () => {
    const order = await online();
    await ok(start(order));
    const token = last();
    assert.equal(await status(send(token, { secret: 'guessed' })), 401);
    assert.equal(await status(send(token, { headers: { 'x-sfpy-signature': '' } })), 401);
    assert.equal(await status(request('POST', '/api/webhooks/nobody', { body: {} })), 404);
    // Signed, but the provider itself does not call it paid.
    assert.equal(await status(send(token)), 200);
    await work();
    assert.equal((await load(order._id)).isPaid, false);
    outside.pay(token);
    const same = { token: 'event-1' };
    assert.deepEqual((await Promise.all([send(token, same), send(token, same), send(token, same)])).map((r) => r.status), [200, 200, 200]);
    await send(token, { token: 'event-2' });
    await Promise.all([work(), work()]);
    assert.deepEqual([(await load(order._id)).isPaid, (await payments()).length], [true, 1]);
    const { rows } = await ok(as(place.admin, 'GET', '/api/integrations/webhooks'));
    assert.deepEqual([rows.length, rows.find((r) => r.deliveries === 3)?.status], [3, 'done']);
    const { connections } = await ok(as(place.admin, 'GET', '/api/integrations'));
    assert.equal(connections[0].webhooks.refused, 2);
  });

  test('a payment that is not what we asked for never pays the order', async () => {
    for (const change of [(t) => outside.pay(t, { amount: 100 }), (t) => { outside.pay(t).client = 'sec_someone-else'; }, (t) => { outside.pay(t).reference = 'OTHER-1'; }]) {
      const order = await online();
      await ok(start(order));
      change(last());
      assert.equal(await state(order), 'checking');
      assert.equal((await load(order._id)).isPaid, false);
      assert.equal(await status(start(order)), 409, 'they are not asked to pay again');
    }
    assert.deepEqual((await attempts()).map((a) => a.state), ['wrong', 'wrong', 'wrong']);
    assert.equal((await ok(as(place.admin, 'GET', '/api/integrations'))).attention.payments, 3);
  });

  test('opening the page twice does not make a second payment', async () => {
    const order = await online();
    const answers = await Promise.all([start(order), start(order), start(order)]);
    assert.equal(answers.some((r) => r.status === 200), true);
    await ok(start(order));
    assert.deepEqual([outside.trackers.size, (await attempts()).length], [1, 1]);
    outside.pay(last());
    assert.deepEqual(await ok(start(order)), { paid: true });
    assert.equal(outside.trackers.size, 1);
  });

  test('nobody else can pay for, look at or confirm the order', async () => {
    const order = await online();
    const other = await person('customer', 'other');
    assert.deepEqual([await status(start(order, other)), await status(as(other, 'GET', `/api/online/orders/${order._id}`)), await status(request('POST', `/api/online/orders/${order._id}`))], [404, 404, 401]);
    for (const step of ['verify', 'reject', 'resubmit', 'cash']) {
      const res = await as(step === 'resubmit' ? place.customer : place.admin, 'POST', `/api/payments/orders/${order._id}/${step}`, { reference: 'X1', reason: 'No money' });
      assert.ok(res.status >= 400, step);
    }
    assert.equal((await load(order._id)).isPaid, false);
    const cashier = await person('cashier');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    assert.equal(await status(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 1 }], orderType: 'pickup', payment: { method: 'Online', reference: 'X', received: true } })), 400, 'not at the counter');
  });

  test('an order that is not paid in time is cancelled; one paid at the last moment is not', async () => {
    const [late, justInTime] = [await online(), await online()];
    await ok(start(late)); await ok(start(justInTime));
    outside.pay(last());
    await work();
    assert.equal((await load(late._id)).status, 'PENDING', 'not yet');
    await work(46 * 60000);
    const [a, b] = [await load(late._id), await load(justInTime._id)];
    assert.deepEqual([a.status, a.cancelReason, b.status, b.isPaid], ['CANCELLED', 'It was not paid in time', 'PENDING', true]);
  });

  test('when the provider cannot be asked, the order is not cancelled', async () => {
    const order = await online();
    await ok(start(order));
    outside.trouble = [({ path }) => (path.startsWith('/reporter') ? { status: 503 } : undefined)];
    assert.equal(await state(order), 'unsure');
    await work(46 * 60000);
    assert.equal((await load(order._id)).status, 'PENDING');
    outside.trouble = [];
    outside.pay(last());
    await work(3600000);
    assert.equal((await load(order._id)).isPaid, true);
  });

  test('money for a cancelled order is kept apart and can be given back once', async () => {
    const order = await online();
    await ok(start(order));
    const token = last();
    await ok(as(place.admin, 'PUT', `/api/orders/${order._id}/status`, { status: 'CANCELLED', reason: 'Closed' }));
    outside.pay(token);
    await send(token);
    await work();
    const [attempt] = await attempts();
    assert.ok(['extra', 'paid'].includes(attempt.state), attempt.state);
    if (attempt.state === 'extra') {
      const back = () => as(place.admin, 'POST', `/api/integrations/payments/${attempt._id}/return`, { reason: 'Cancelled' });
      assert.deepEqual((await Promise.all([back(), back()])).map((r) => r.status).sort(), [200, 409]);
    } else await ok(refund(order, { amount: order.totalPrice }));
    await work(DAY);
    assert.equal(outside.trackers.get(token).refunded, order.totalPrice * 100);
  });

  test('a refund counts only after the provider gave the money back', async () => {
    const order = await paidOrder();
    await ok(refund(order, { amount: 200, requestId: 'r-1' }));
    let now = await load(order._id);
    assert.deepEqual([now.refundedAmount || 0, (await payments())[0].refundsWaiting], [0, 200]);
    assert.match((await refund(order, { amount: order.totalPrice })).body.message, /Only Rs/, 'the same money is not promised twice');
    await work(DAY);
    now = await load(order._id);
    assert.deepEqual([now.refundedAmount, now.paymentStatus, (await payments())[0].refundsWaiting, outside.trackers.get(last()).refunded], [200, 'partly_refunded', 0, 20000]);
    assert.equal(await status(refund(order, { amount: 100, requestId: 'r-2' }, await person('cashier'))), 403);
  });

  test('a refund that the provider refuses is not counted, and can be asked again', async () => {
    const order = await paidOrder();
    outside.trouble = [({ path }) => (path.endsWith('/refund') ? { status: 400, body: { status: { errors: ['Not settled'] } } } : undefined)];
    await ok(refund(order, { amount: 200 }));
    await work(DAY);
    assert.deepEqual([(await load(order._id)).refundedAmount || 0, (await payments())[0].refundsWaiting], [0, 0]);
    const failed = (await jobs({ type: 'payment.refund' }))[0];
    assert.deepEqual([failed.status, /Not settled/.test(failed.error)], ['failed', true]);
    outside.trouble = [];
    await ok(refund(order, { amount: 200 }));
    await work(DAY);
    assert.equal((await load(order._id)).refundedAmount, 200);
  });

  test('when the answer to a refund is lost, it is looked up, not sent again', async () => {
    const order = await paidOrder();
    let lost = 0;
    outside.trouble = [({ path }) => { if (!path.endsWith('/refund')) return undefined; lost += 1; return 'lost'; }];
    await ok(refund(order, { amount: 200 }));
    await work(DAY);
    assert.equal((await jobs({ type: 'payment.refund' }))[0].status, 'unknown');
    await work(3600000);
    assert.deepEqual([lost, (await load(order._id)).refundedAmount, outside.trackers.get(last()).refunded], [1, 200, 20000]);
  });

  test('a refund given in cash instead does not reach the provider', async () => {
    const order = await paidOrder();
    const cashier = await person('manager');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 5000 }));
    await ok(as(cashier, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'cash', amount: 100 }));
    await work(DAY);
    assert.deepEqual([(await load(order._id)).refundedAmount, outside.trackers.get(last()).refunded], [100, 0]);
  });

  test('the daily comparison finds what the messages missed', async () => {
    const [order, other] = [await online(), await paidOrder()];
    const { planReconciliation } = require('../services/onlinePaymentService');
    await ok(start(order));
    outside.pay(last());
    const paid = [...outside.trackers.values()][0];
    Object.assign(paid, { refunded: paid.paid, state: 'TRACKER_REFUNDED' });
    await planReconciliation('2026-01-01'); await planReconciliation('2026-01-01');
    await work();
    assert.equal((await load(order._id)).isPaid, true);
    const problem = (await attempts()).find((a) => String(a.order) === String(other._id)).problem;
    assert.match(problem, /refunded at the provider, but not here/);
    assert.equal((await jobs({ type: 'payment.compare' })).length, 1);
  });

  test('a test payment in the sandbox touches no order and no sales', async () => {
    const sandbox = await useSafepay(place, { environment: 'sandbox' });
    const { id, url } = await ok(as(place.admin, 'POST', `/api/integrations/connections/${sandbox._id}/test-payment`));
    assert.match(url, /environment=sandbox/);
    outside.pay(last());
    assert.equal((await ok(as(place.admin, 'POST', `/api/integrations/payments/${id}/check`))).state, 'paid');
    assert.deepEqual([(await payments()).length, (await ok(as(place.admin, 'GET', '/api/integrations/payments'))).rows[0].isTest], [0, true]);
    assert.equal(await status(as(place.admin, 'POST', `/api/integrations/connections/${saved._id}/test-payment`)), 400, 'never with the live account');
  });

  test('switched off: no new online orders, but money on its way is still recorded', async () => {
    const order = await online();
    await ok(start(order));
    await ok(enable(place, saved._id, false));
    assert.equal((await place.tryOrder({ paymentMethod: 'Online' })).status, 400);
    outside.pay(last());
    await send(last());
    await work();
    assert.equal((await load(order._id)).isPaid, true);
  });

  test('online sales are in the day’s figures under their own account', async () => {
    const order = await paidOrder();
    const day = (await ok(request('GET', '/api/settings'))).businessDate;
    const { figures } = await ok(as(place.admin, 'GET', `/api/finance/days/${day}`));
    assert.equal(figures.accounts.find((a) => a.account === 'Online').received, order.totalPrice);
  });
});
