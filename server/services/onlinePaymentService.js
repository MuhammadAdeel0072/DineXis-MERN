// Paying online. The customer's browser and the provider's message only tell us
// to look; whether an order was paid is decided by asking the provider.
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const OnlinePayment = require('../models/OnlinePayment');
const OnlineRefund = require('../models/OnlineRefund');
const Connection = require('../models/IntegrationConnection');
const { catalogue } = require('./integrations/providers');
const { activeFor, contextOf, load } = require('./integrations/connections');
const { ProviderError } = require('./integrations/providerCall');
const { plan, handle, MINUTE } = require('./integrations/jobs');
const { onEvent } = require('./integrations/webhooks');
const { requestRefund } = require('./onlineRefunds');
const { receiveOnline, finishOnlineRefund } = require('./paymentRecordService');
const { transitionOrder, announceNewOrder, announceUpdate, sameId } = require('./orderService');
const { noteStatus } = require('./notificationService');
const { awaitsOnline } = require('./paymentRules');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');

const NOT_NOW = 'Online payment is not available at the moment. Please choose another payment method.';
const DAY = 24 * 60 * MINUTE;

/** The account customers pay into. A sandbox never takes a customer's order. */
const liveConnection = async () => {
  const connection = await activeFor('payment');
  return connection?.environment === 'production' ? connection : null;
};
const isAvailable = async () => Boolean(await liveConnection());
const assertAvailable = async () => { if (!await isAvailable()) throw httpError(400, NOT_NOW); };

const minutesFor = (connection) => connection?.settings?.minutes || 45;
/** Inside the transaction of a new order: it is cancelled if nobody pays. */
const begin = async (order) => plan('payment.expire', {
  key: String(order._id), title: `Cancel order ${order.orderNumber} if it is not paid`, entityId: order._id, branch: order.branch, delay: minutesFor(await liveConnection()) * MINUTE,
});

const siteUrl = () => (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const adminUrl = () => (process.env.ADMIN_URL || `${siteUrl()}/admin`).replace(/\/+$/, '');

const openAtProvider = async (connection, online, { returnUrl, cancelUrl }) => {
  const context = contextOf(connection);
  const { payment } = context.provider;
  try {
    if (!online.tracker) {
      online.tracker = await payment.createPayment(context, { amount: online.amount, reference: online.reference });
      await online.save();
    }
    return await payment.checkoutUrl(context, { tracker: online.tracker, returnUrl, cancelUrl });
  } catch (error) {
    if (!online.tracker) await OnlinePayment.updateOne({ _id: online._id }, { $set: { state: 'closed', problem: error.message.slice(0, 300) } });
    if (error instanceof ProviderError) { console.error('Online payment could not start:', error.message); throw httpError(502, 'The payment page could not be opened. Please try again in a moment.'); }
    throw error;
  }
};

// --- What the provider says ---

/** Why a paid attempt is not the payment we asked for, or nothing. */
const mismatch = (online, seen) => {
  if (!seen.isOurs) return 'It was paid to another account';
  if (seen.environment && seen.environment !== online.environment) return 'It comes from another environment';
  if (seen.reference !== online.reference) return 'It is for another order';
  if (seen.currency !== 'PKR' || seen.amount !== online.amount) return `Rs ${online.amount} was asked, but ${seen.currency || '?'} ${seen.amount ?? '?'} was paid`;
  return '';
};

/** Record what the provider said. Returns the attempt as it is now. */
const apply = async (id, seen) => {
  let received = null;
  const online = await runInTransaction(async () => {
    received = null;
    const attempt = await OnlinePayment.findById(id);
    Object.assign(attempt, { providerState: seen.providerState, checkedAt: new Date(), ...(seen.card && { card: seen.card }), ...(seen.fee !== undefined && { fee: seen.fee, net: seen.net }) });
    if (seen.state === 'paid' && ['open', 'closed'].includes(attempt.state)) {
      attempt.paidAt = new Date();
      const wrong = mismatch(attempt, seen);
      const order = !wrong && attempt.order ? await Order.findById(attempt.order) : null;
      if (wrong) Object.assign(attempt, { state: 'wrong', problem: wrong });
      else if (!attempt.order) attempt.state = 'paid';
      else if (!order || !awaitsOnline(order) || order.totalPrice !== attempt.amount) {
        Object.assign(attempt, { state: 'extra', problem: order?.isPaid ? 'This order was already paid another way' : 'The order no longer expects this payment' });
      } else {
        attempt.payment = (await receiveOnline(order, { reference: attempt.tracker }))._id;
        attempt.state = 'paid';
        if (order.status === 'PENDING') await noteStatus(order, 'PENDING');
        await order.save();
        received = order;
      }
      if (['wrong', 'extra'].includes(attempt.state)) {
        await recordAudit(null, 'payment.online_problem', `Online payment ${attempt.reference} needs attention: ${attempt.problem}`, { entity: 'order', entityId: attempt.order });
      }
    } else if (['cancelled', 'expired', 'reversed'].includes(seen.state) && attempt.state === 'open') {
      attempt.state = 'closed';
    } else if (seen.state === 'reversed' && ['paid', 'extra'].includes(attempt.state)) {
      attempt.problem = 'The provider took this payment back';
    } else if (seen.disputed) {
      attempt.problem = 'The customer disputes this payment at their bank';
    }
    await attempt.save();
    return attempt;
  });
  if (received) {
    if (received.status === 'PENDING') announceNewOrder(received);
    await announceUpdate(received);
  }
  return online;
};

const check = async (online) => {
  const connection = await Connection.findById(online.connection);
  if (!connection) throw new ProviderError('final', 'The connection of this payment is gone');
  const context = contextOf(connection);
  return apply(online._id, await context.provider.payment.lookUp(context, online.tracker));
};

// --- For customers ---

const ownOrder = async (orderId, user) => {
  const order = mongoose.isValidObjectId(orderId) && await Order.findById(orderId);
  if (!order || !sameId(order.user, user._id)) throw httpError(404, 'Order not found');
  return order;
};

/** The address of the payment page for an order. Asking again gives the same payment. */
const start = async (orderId, user) => {
  const order = await ownOrder(orderId, user);
  if (order.isPaid) return { paid: true };
  if (order.status === 'CANCELLED') throw httpError(409, 'This order was cancelled');
  if (!awaitsOnline(order)) throw httpError(409, 'This order is not paid online');
  const toCheck = 'We received a payment that needs checking. Please call the restaurant.';
  if (await OnlinePayment.exists({ order: order._id, state: { $in: ['wrong', 'extra'] } })) throw httpError(409, toCheck);
  const connection = await liveConnection();
  if (!connection) throw httpError(409, NOT_NOW);

  let online = await OnlinePayment.findOne({ order: order._id, state: 'open' });
  if (online?.tracker) {
    // They may have paid already, in another window.
    online = await check(online).catch((error) => { if (error instanceof ProviderError) throw httpError(502, 'We cannot check your payment right now. Please try again in a moment.'); throw error; });
    if (online.state === 'paid') return { paid: true };
    if (['wrong', 'extra'].includes(online.state)) throw httpError(409, toCheck);
  }
  const usable = online?.state === 'open' && online.tracker && online.amount === order.totalPrice && String(online.connection) === String(connection._id);
  if (!usable) {
    if (online?.state === 'open') {
      if (!online.tracker && Date.now() - online.createdAt < MINUTE) throw httpError(409, 'The payment page is already being opened');
      await OnlinePayment.updateOne({ _id: online._id, state: 'open' }, { $set: { state: 'closed' } });
    }
    const count = await OnlinePayment.countDocuments({ order: order._id });
    if (count >= 20) throw httpError(409, 'There were too many attempts. Please call the restaurant.');
    try {
      online = await OnlinePayment.create({
        branch: order.branch, order: order._id, connection: connection._id, provider: connection.provider, environment: connection.environment,
        reference: `${order.orderNumber}-${count + 1}`, amount: order.totalPrice, by: user._id,
      });
    } catch (error) {
      if (error.code === 11000) throw httpError(409, 'The payment page is already being opened');
      throw error;
    }
  }
  const back = `${siteUrl()}/order-success?id=${order._id}`;
  return { url: await openAtProvider(connection, online, { returnUrl: back, cancelUrl: `${back}&cancelled=1` }) };
};

/** How the payment of an order stands. Asks the provider, at most every few seconds. */
const statusOf = async (orderId, user) => {
  const order = await ownOrder(orderId, user);
  let state = order.isPaid ? 'paid' : order.status === 'CANCELLED' ? 'cancelled' : 'open';
  if (state === 'open' && awaitsOnline(order)) {
    const online = await OnlinePayment.findOne({ order: order._id }).sort({ _id: -1 });
    if (['wrong', 'extra'].includes(online?.state)) state = 'checking';
    else if (online?.tracker && !(online.checkedAt > Date.now() - 3000)) {
      try {
        const now = await check(online);
        if (now.state === 'paid') state = 'paid';
        else if (['wrong', 'extra'].includes(now.state)) state = 'checking';
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        state = 'unsure';
      }
    }
  }
  return { state, orderNumber: order.orderNumber, amount: order.totalPrice };
};

// --- For the owner ---

const TEST_AMOUNT = 100;
/** A payment without an order, to try the sandbox from start to end. */
const startTest = async (connectionId, actor) => {
  const connection = await load(connectionId);
  if (connection.kind !== 'payment' || connection.environment !== 'sandbox') throw httpError(400, 'Test payments are made with the sandbox');
  if (!siteUrl()) throw httpError(409, 'Set PUBLIC_URL on the server first');
  const online = await OnlinePayment.create({
    isTest: true, connection: connection._id, provider: connection.provider, environment: 'sandbox', reference: `TEST-${crypto.randomBytes(5).toString('hex')}`, amount: TEST_AMOUNT, by: actor._id,
  });
  const back = `${adminUrl()}/integrations?payment=${online._id}`;
  const url = await openAtProvider(connection, online, { returnUrl: back, cancelUrl: back });
  await recordAudit(actor, 'integration.test_payment', `Started a test payment with ${catalogue[connection.provider].name}`, { entity: 'integration', entityId: connection._id });
  return { id: online._id, url };
};

const findOnline = async (id) => {
  const online = mongoose.isValidObjectId(id) && await OnlinePayment.findOne({ _id: id });
  if (!online) throw httpError(404, 'Payment not found');
  return online;
};
const checkAgain = async (id) => {
  const online = await findOnline(id);
  if (!online.tracker) throw httpError(409, 'The payment page was never opened');
  try { return await check(online); } catch (error) { if (error instanceof ProviderError) throw httpError(502, error.message); throw error; }
};

/** Money that belongs to no order goes back in full. */
const returnExtra = (id, reason, actor) => runInTransaction(async () => {
  const online = await findOnline(id);
  if (!(online.state === 'extra' || (online.isTest && online.state === 'paid'))) throw httpError(409, 'Refund this payment with its order');
  if (await OnlineRefund.exists({ online: online._id, state: { $ne: 'failed' } })) throw httpError(409, 'This refund is already on its way');
  online.markModified('state'); // two people at once: one of them waits
  await online.save();
  await requestRefund(online, { actor, amount: online.amount, reason });
  await recordAudit(actor, 'payment.refund_asked', `Asked ${online.provider} to refund Rs ${online.amount} of ${online.reference}: ${reason}`, { entity: 'order', entityId: online.order });
  return online;
});

// --- Work done later ---

onEvent('payment', async (event) => {
  const online = event.subject && await OnlinePayment.findOne({ provider: event.provider, tracker: event.subject });
  if (!online) return null; // for example a payment link made in the provider's dashboard
  const now = await check(online);
  return `${online.reference}: ${now.state}${now.problem ? `. ${now.problem}` : ''}`;
});

handle('payment.expire', {
  canCheck: true,
  run: async (job) => {
    const order = await Order.findOne({ _id: job.entityId });
    const waits = (o) => o && awaitsOnline(o) && o.status === 'PENDING';
    if (!waits(order)) return { result: 'Nothing to do' };
    const online = await OnlinePayment.findOne({ order: order._id, state: 'open', tracker: { $exists: true } });
    if (online && (await check(online)).state === 'paid') return { result: 'It was paid' };
    if (!waits(await Order.findOne({ _id: order._id }))) return { result: 'Nothing to do' };
    await transitionOrder(order._id, 'CANCELLED', { reason: 'It was not paid in time', guard: (o) => { if (!waits(o)) throw httpError(409, 'It was paid meanwhile'); } });
    return { result: 'Cancelled: it was not paid' };
  },
});

/** Call inside a transaction. */
const settleRefund = async (ask, { done, error }) => {
  const fresh = await OnlineRefund.findById(ask._id);
  if (fresh.state !== 'waiting') return;
  Object.assign(fresh, { state: done ? 'done' : 'failed', error });
  await fresh.save();
  if (fresh.order) {
    const order = await Order.findOne({ _id: fresh.order });
    await finishOnlineRefund(order, fresh, { done });
    await order.save();
  } else if (done) await OnlinePayment.updateOne({ _id: fresh.online }, { $set: { state: 'returned' }, $unset: { problem: 1 } });
};
const finishRefund = (ask, answer) => runInTransaction(() => settleRefund(ask, answer));
const announceRefund = async (ask) => { if (ask.order) await announceUpdate(await Order.findOne({ _id: ask.order })); };

handle('payment.refund', {
  canCheck: true,
  evenWhenOff: true,
  noRetry: 'Ask for the refund again with the order',
  run: async (job, { unsure }) => {
    const ask = await OnlineRefund.findById(job.entityId);
    if (ask.state !== 'waiting') return { result: 'Already handled' };
    const online = await OnlinePayment.findById(ask.online);
    const context = contextOf(await load(online.connection));
    const { lookUp, refund } = context.provider.payment;
    const seen = await lookUp(context, online.tracker);
    if (unsure && ask.askedAt) {
      // We asked before and got no answer. A second request would be a second refund.
      const whole = ask.amount === online.amount && seen.providerState === 'TRACKER_REFUNDED';
      const known = ask.balanceBefore !== undefined && seen.balance !== undefined;
      if (whole || (known && seen.balance <= ask.balanceBefore - ask.amount + 0.001)) {
        await finishRefund(ask, { done: true });
        await announceRefund(ask);
        return { result: 'The provider had already given it back' };
      }
      if (!known || seen.balance !== ask.balanceBefore) {
        throw Object.assign(new ProviderError('unknown', 'We cannot tell whether this refund happened. Look in the provider’s dashboard.'), { hold: true });
      }
    }
    Object.assign(ask, { askedAt: new Date(), balanceBefore: seen.balance });
    await ask.save();
    await refund(context, { tracker: online.tracker, amount: ask.amount });
    await finishRefund(ask, { done: true });
    await announceRefund(ask);
    return { result: `Rs ${ask.amount} was given back` };
  },
  failed: async (job, message) => {
    const ask = await OnlineRefund.findById(job.entityId);
    await finishRefund(ask, { done: false, error: message });
    await announceRefund(ask);
  },
  decide: async (job, { arrived }) => {
    await settleRefund(await OnlineRefund.findById(job.entityId), { done: arrived, error: arrived ? undefined : 'It did not happen' });
    return arrived ? 'done' : 'failed';
  },
});

/** Once a day: compare the last days with the provider. */
const planReconciliation = async (day) => {
  const recent = await OnlinePayment.distinct('connection', { createdAt: { $gt: new Date(Date.now() - 4 * DAY) } });
  for (const connection of await Connection.find({ _id: { $in: recent } })) {
    await plan('payment.compare', { key: `${connection._id}:${day}`, title: `Compare online payments up to ${day}`, connection });
  }
};
handle('payment.compare', {
  canCheck: true,
  evenWhenOff: true,
  run: async (job) => {
    const attempts = await OnlinePayment.find({ connection: job.connection, tracker: { $exists: true }, state: { $ne: 'returned' }, createdAt: { $gt: new Date(Date.now() - 4 * DAY) } }).sort({ _id: 1 });
    const context = contextOf(await load(job.connection));
    let problems = 0;
    for (const attempt of attempts) {
      const seen = await context.provider.payment.lookUp(context, attempt.tracker);
      const now = await apply(attempt._id, seen);
      if (now.state === 'open' && now.createdAt < Date.now() - 2 * DAY) await OnlinePayment.updateOne({ _id: now._id, state: 'open' }, { $set: { state: 'closed' } });
      const refunded = ['TRACKER_REFUNDED', 'TRACKER_PARTIAL_REFUND'].includes(seen.providerState);
      const ours = await OnlineRefund.exists({ online: attempt._id, state: { $in: ['done', 'waiting'] } });
      let { problem } = now;
      if (now.state === 'paid' && refunded && !ours) problem = 'It was refunded at the provider, but not here';
      if (now.state === 'paid' && !refunded && await OnlineRefund.exists({ online: attempt._id, state: 'done' })) problem = 'It was refunded here, but the provider does not show it';
      if (problem !== now.problem) await OnlinePayment.updateOne({ _id: now._id }, { $set: { problem } });
      if (problem) problems += 1;
    }
    return { result: `${attempts.length} compared, ${problems} with a problem` };
  },
});

module.exports = { isAvailable, assertAvailable, begin, start, statusOf, startTest, checkAgain, returnExtra, planReconciliation, adminUrl, siteUrl };
