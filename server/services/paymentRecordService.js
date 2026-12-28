// The only code that marks an order paid, rejected or refunded. Functions
// taking a loaded `order` run inside the caller's transaction and leave
// saving that order to the caller.
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const OnlinePayment = require('../models/OnlinePayment');
const OnlineRefund = require('../models/OnlineRefund');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { nextNumber, moneyTime } = require('./numberService');
const { round } = require('./money');
const { leftToPay, shareParts } = require('./billRules');
const { isCash, paymentKind, referenceKey, TRANSFERS, ONLINE, SPLIT } = require('./paymentRules');
const { refundTax } = require('./salesService');
const { notePayment } = require('./notificationService');
const { reportSale, reportRefund } = require('./fiscalService');
const { settlePoints } = require('./LoyaltyService');
const { requestRefund } = require('./onlineRefunds');

const name = (order) => `#${order.orderNumber}`;
const livePayments = (order) => Payment.find({ order: order._id, live: true }).sort({ part: 1 });
const isIn = (payment) => ['verified', 'refunded'].includes(payment.status);
const sum = (list, key) => round(list.reduce((total, item) => total + (item[key] || 0), 0));

/**
 * The transfer that staff are looking at. Without an id it is the only one
 * waiting; null when none is.
 */
const waitingTransfer = async (order, paymentId) => {
  const waiting = (await livePayments(order)).filter((p) => p.status === 'pending');
  if (paymentId) {
    const found = waiting.find((p) => String(p._id) === String(paymentId));
    if (!found) throw httpError(404, 'This payment is not waiting to be checked');
    return found;
  }
  if (waiting.length > 1) throw httpError(400, 'This bill has more than one transfer. Choose which one.');
  if (!waiting.length && order.paymentMethod === SPLIT) throw httpError(409, 'No transfer of this bill is waiting to be checked');
  return waiting[0] || null;
};

const newPayment = (order, fields) => new Payment({
  order: order._id,
  method: paymentKind(order),
  amount: order.totalPrice,
  tax: order.taxPrice || 0,
  live: true,
  ...fields,
});

const saveUnique = async (payment) => {
  try {
    return await payment.save();
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.referenceKey) {
      throw httpError(409, 'This payment reference was already used');
    }
    throw error;
  }
};

/**
 * The total of an open bill: what its payments come to, and the rest with the
 * tax of the way it is expected to be paid.
 */
const setTotal = (order, live) => {
  if (!order.taxRates || order.isPaid) return;
  const paid = { amount: sum(live, 'amount'), tax: sum(live, 'tax') };
  const rest = leftToPay(order, order.paymentMethod === SPLIT ? 'cash' : paymentKind(order), paid);
  order.totalPrice = round(paid.amount + rest.amount);
  order.taxPrice = round(paid.tax + rest.tax);
};
const retotal = async (order) => setTotal(order, await livePayments(order));

/** Bring the order in step with its payments, after any of them changed. */
const updateOrder = async (order) => {
  const live = await livePayments(order);
  setTotal(order, live);
  const received = live.filter(isIn);
  const paid = sum(received, 'amount');
  const back = sum(received, 'refundedAmount');
  order.paidAmount = paid;
  order.paidTax = sum(received, 'tax');
  order.refundedAmount = back;
  if (!order.isPaid && received.length && paid >= order.totalPrice) {
    order.isPaid = true;
    order.paidAt = received.reduce((last, p) => (p.paidAt > last ? p.paidAt : last), received[0].paidAt);
    order.paymentNote = undefined;
    // Inside the payment's transaction, so receipts have no gaps.
    order.receiptNumber = `R-${String(await nextNumber('receipt')).padStart(6, '0')}`;
    await reportSale(order);
  }
  if (live.some((p) => p.status === 'pending')) order.paymentStatus = 'pending';
  else if (back > 0) order.paymentStatus = back >= paid ? 'refunded' : 'partly_refunded';
  else if (order.isPaid) order.paymentStatus = 'verified';
  else order.paymentStatus = paid > 0 ? 'partly_paid' : 'unpaid';
  // No part of a split bill was found: it can be paid like any other.
  if (!live.length && order.paymentMethod === SPLIT) order.paymentMethod = 'cod';
};

/** Money came in. The order is paid once its payments make up the total. */
const receive = async (order, payment, actor) => {
  await Transaction.create({
    type: 'income', amount: payment.amount, category: 'order', description: `Payment for order ${name(order)}`,
    order: order._id, paymentMethod: order.paymentMethod === SPLIT ? payment.method : order.paymentMethod, performedBy: actor?._id, transactionDate: payment.paidAt,
  });
  await updateOrder(order);
};

/** A new transfer order: the customer says they paid, staff will check. */
const openTransfer = async (order, reference) => {
  await retotal(order);
  await saveUnique(newPayment(order, { status: 'pending', reference, referenceKey: referenceKey(reference) }));
  order.paymentReference = reference;
  order.paymentStatus = 'pending';
  order.paymentNote = undefined;
};

const assertOpen = (order) => {
  if (order.isPaid) throw httpError(409, 'This order is already paid');
};
const assertTransfer = (order) => {
  if (isCash(order)) throw httpError(409, 'This is a cash order');
};
const assertNotOnline = (order) => {
  if (paymentKind(order) === ONLINE) throw httpError(409, 'Only the payment provider can confirm an online payment');
};
const assertNotOwn = (order, actor) => {
  if (order.user && String(order.user) === String(actor._id)) {
    throw httpError(403, 'Someone else must handle the payment of your own order');
  }
};

const verifyTransfer = async (order, { actor, reference, paymentId }) => {
  assertOpen(order);
  assertTransfer(order);
  assertNotOnline(order);
  assertNotOwn(order, actor);
  const payment = (await waitingTransfer(order, paymentId)) || newPayment(order, { reference: order.paymentReference });
  if (reference) payment.reference = reference;
  if (payment.reference && order.paymentMethod !== SPLIT) order.paymentReference = payment.reference;
  Object.assign(payment, {
    status: 'verified', referenceKey: referenceKey(payment.reference), paidAt: await moneyTime(), verifiedBy: actor._id,
  });
  await saveUnique(payment);
  await receive(order, payment, actor);
  await recordAudit(actor, 'payment.verified', `Verified ${order.paymentMethod === SPLIT ? payment.method : order.paymentMethod} payment of Rs ${payment.amount} for order ${name(order)}`, {
    entity: 'order', entityId: order._id, details: { reference: payment.reference },
  });
  await notePayment(order, 'received');
};

const closeUnpaid = (payment, { actor, reason }) => {
  Object.assign(payment, {
    status: 'rejected', rejectedAt: new Date(), rejectedBy: actor._id, rejectionReason: reason, live: undefined, referenceKey: undefined,
  });
  return payment.save();
};

const rejectTransfer = async (order, { actor, reason, paymentId }) => {
  assertOpen(order);
  assertTransfer(order);
  assertNotOnline(order);
  if (order.paymentStatus === 'rejected') throw httpError(409, 'This payment was already rejected');
  const payment = (await waitingTransfer(order, paymentId)) || newPayment(order, { reference: order.paymentReference });
  const [split, { reference }] = [order.paymentMethod === SPLIT, payment];
  await closeUnpaid(payment, { actor, reason });
  if (split) await updateOrder(order);
  else order.paymentStatus = 'rejected';
  order.paymentNote = reason;
  await recordAudit(actor, 'payment.rejected', `Rejected ${split ? payment.method : order.paymentMethod} payment for order ${name(order)}: ${reason}`, {
    entity: 'order', entityId: order._id, details: { reference },
  });
  await notePayment(order, 'problem', reason);
};

/** The customer corrects their reference, or pays again after a rejection. */
const resubmitTransfer = async (order, { reference }) => {
  assertOpen(order);
  assertTransfer(order);
  if (order.status === 'CANCELLED') throw httpError(409, 'This order was cancelled');
  if (!TRANSFERS.includes(paymentKind(order))) throw httpError(409, 'This order cannot be paid by transfer');
  const payment = await waitingTransfer(order);
  if (!payment) return openTransfer(order, reference);
  payment.reference = reference;
  payment.referenceKey = referenceKey(reference);
  await saveUnique(payment);
  order.paymentReference = reference;
  return undefined;
};

/** The guest will pay cash instead of the transfers that nobody has confirmed. */
const switchToCash = async (order, { actor, paymentId }) => {
  assertOpen(order);
  assertTransfer(order);
  if (['CANCELLED', 'DELIVERED'].includes(order.status)) throw httpError(409, 'This order is already finished');
  const before = order.paymentMethod;
  if (before === SPLIT) {
    const waiting = paymentId ? [await waitingTransfer(order, paymentId)] : (await livePayments(order)).filter((p) => p.status === 'pending');
    if (!waiting.length) throw httpError(409, 'No transfer of this bill is waiting to be checked');
    for (const payment of waiting) await closeUnpaid(payment, { actor, reason: 'Changed to cash' });
    await updateOrder(order);
    order.paymentNote = undefined;
    await recordAudit(actor, 'payment.to_cash', `Rs ${sum(waiting, 'amount')} of order ${name(order)} changed from transfer to cash`, { entity: 'order', entityId: order._id });
    return;
  }
  if (order.paymentStatus !== 'rejected') {
    await closeUnpaid((await waitingTransfer(order, paymentId)) || newPayment(order, { reference: order.paymentReference }), { actor, reason: 'Changed to cash' });
  }
  order.paymentMethod = 'cod';
  order.paymentStatus = 'unpaid';
  order.paymentNote = undefined;
  await retotal(order);
  await recordAudit(actor, 'payment.to_cash', `Order ${name(order)} changed from ${before} to cash`, { entity: 'order', entityId: order._id });
};

/**
 * The payment provider confirmed that this order was paid online. Only
 * onlinePaymentService calls this, after asking the provider itself. Money for
 * an order that was cancelled meanwhile is recorded too, so it can be given back.
 */
const receiveOnline = async (order, { reference }) => {
  assertOpen(order);
  if (paymentKind(order) !== ONLINE) throw httpError(409, 'This order is not paid online');
  const payment = newPayment(order, { status: 'verified', reference, referenceKey: referenceKey(reference), paidAt: await moneyTime() });
  await saveUnique(payment);
  order.paymentReference = reference;
  await receive(order, payment, null);
  await recordAudit(null, 'payment.online', `Received Rs ${payment.amount} online for order ${name(order)}`, { entity: 'order', entityId: order._id, details: { reference } });
  await notePayment(order, 'received');
  return payment;
};

/** Cash was handed over: to a rider, or at the counter in a cash shift. */
const recordCash = async (order, { actor, collectedBy = actor._id, shift, tendered }) => {
  assertOpen(order);
  if (!isCash(order)) throw httpError(409, 'This order is not paid in cash');
  if (tendered !== undefined && tendered < order.totalPrice) throw httpError(400, 'The cash given is less than the total');
  const payment = newPayment(order, {
    status: 'verified', paidAt: await moneyTime(), collectedBy, shift,
    ...(tendered !== undefined && { tendered, change: round(tendered - order.totalPrice) }),
  });
  await payment.save();
  order.codCollected = true;
  await receive(order, payment, actor);
  return payment;
};

/**
 * One bill, several payments: parts of { method, amount } with `tendered` for
 * cash, or `reference` and `received` for a transfer. Together they make up
 * what is still to pay; transfers nobody has confirmed are replaced. Each part
 * carries its share of the tax, and the shares add up to the tax of the bill.
 */
const payInParts = async (order, { parts, actor, shift }) => {
  assertOpen(order);
  if (parts.some((part) => part.received)) assertNotOwn(order, actor);
  const live = await livePayments(order);
  const kept = live.filter(isIn);
  for (const payment of live.filter((p) => !isIn(p))) await closeUnpaid(payment, { actor, reason: 'Paid another way' });
  // One part alone takes all that is left.
  const shares = shareParts(order, parts, { amount: sum(kept, 'amount'), tax: sum(kept, 'tax') });

  order.paymentMethod = SPLIT;
  order.paymentReference = undefined;
  order.paymentNote = undefined;
  let number = Math.max(0, ...live.map((p) => p.part));
  for (const [i, { method, tendered, reference, received }] of parts.entries()) {
    const { amount, tax } = shares[i];
    const cash = method === 'cod';
    if (cash && tendered !== undefined && tendered < amount) throw httpError(400, `The cash given is less than Rs ${amount}`);
    number += 1;
    const payment = newPayment(order, {
      part: number, method: cash ? 'cash' : method, amount, tax,
      ...(cash
        ? { status: 'verified', collectedBy: actor._id, shift, ...(tendered !== undefined && { tendered, change: round(tendered - amount) }) }
        : { status: received ? 'verified' : 'pending', reference, referenceKey: referenceKey(reference), ...(received && { verifiedBy: actor._id }) }),
      ...((cash || received) && { paidAt: await moneyTime() }),
    });
    await saveUnique(payment);
    if (cash || received) await receive(order, payment, actor);
  }
  await updateOrder(order);
  await recordAudit(actor, 'payment.split', `Order ${name(order)} paid in parts: ${parts.map((part, i) => `${part.method === 'cod' ? 'cash' : part.method} Rs ${shares[i].amount}`).join(', ')}`, {
    entity: 'order', entityId: order._id, details: { waiting: parts.filter((part) => part.method !== 'cod' && !part.received).length },
  });
};

/** What came in for an order. Orders paid before payments were recorded get
 *  their record when needed. */
const paymentsReceived = async (order) => {
  const live = await livePayments(order);
  if (live.length || !order.isPaid) return live.filter(isIn);
  return [newPayment(order, { status: 'verified', reference: order.paymentReference, paidAt: order.paidAt || order.createdAt })];
};

// The last part takes what is left, so the parts add up to the tax that was paid.
const taxInRefund = (payment, amount, left) => {
  const given = payment.refunds.reduce((sum, back) => sum + refundTax(payment, back), 0);
  if (amount === left) return round((payment.tax || 0) - given);
  return round((payment.tax || 0) * (amount / payment.amount));
};

const askOnlineRefund = async (order, payment, { actor, amount, reason, requestKey }) => {
  const paid = payment.method === ONLINE && await OnlinePayment.findOne({ payment: payment._id });
  if (!paid) throw httpError(400, 'This payment was not made online');
  await requestRefund(paid, { order: order._id, payment: payment._id, actor, amount, reason, requestKey });
  await recordAudit(actor, 'payment.refund_asked', `Asked ${paid.provider} to refund Rs ${amount} for order ${name(order)}: ${reason}`, { entity: 'order', entityId: order._id, details: { amount } });
};

const refundPart = async (order, payment, { actor, amount, reason, method, account, reference, requestKey, drawer }) => {
  const left = round(payment.amount - payment.refundedAmount);
  const free = round(left - (payment.refundsWaiting || 0));
  if (amount > free) throw httpError(409, free > 0 ? `Only Rs ${free} can still be refunded` : left > 0 ? 'A refund of this payment is already on its way' : 'This was already refunded in full');
  if (method === 'online') {
    // Counted as given back only once the provider says so: see finishOnlineRefund.
    await askOnlineRefund(order, payment, { actor, amount, reason, requestKey });
    payment.refundsWaiting = round((payment.refundsWaiting || 0) + amount);
    await payment.save();
    return 0;
  }
  const from = method === 'transfer' ? account || (TRANSFERS.includes(payment.method) ? payment.method : null) : undefined;
  if (from === null) throw httpError(400, 'Choose the account the money was sent from');
  payment.refunds.push({
    amount, tax: taxInRefund(payment, amount, left), reason, method, account: from, reference: reference || undefined, requestKey, shift: await drawer?.(), at: await moneyTime(), by: actor._id,
  });
  payment.refundedAmount = round(payment.refundedAmount + amount);
  if (payment.refundedAmount === payment.amount) payment.status = 'refunded';
  await payment.save();
  await Transaction.create({
    type: 'refund', amount, category: 'refund', description: `Refund for order ${name(order)}: ${reason}`,
    order: order._id, paymentMethod: method, performedBy: actor._id,
  });
  await recordAudit(actor, 'payment.refunded', `Refunded Rs ${amount} for order ${name(order)}: ${reason}`, {
    entity: 'order', entityId: order._id, details: { amount, method, account: from },
  });
  return amount;
};

/** What follows from money that was given back: points, and the tax office. */
const afterRefund = async (order, amount) => {
  await updateOrder(order);
  await settlePoints(order);
  await reportRefund(order, amount);
  await notePayment(order, 'refunded', amount);
};

/** The provider answered about a refund. `ask` is the OnlineRefund. */
const finishOnlineRefund = async (order, ask, { done }) => {
  const payment = await Payment.findById(ask.payment);
  payment.refundsWaiting = Math.max(0, round((payment.refundsWaiting || 0) - ask.amount));
  if (!done) { await payment.save(); return; }
  await payment.save();
  const left = round(payment.amount - payment.refundedAmount);
  payment.refunds.push({ amount: ask.amount, tax: taxInRefund(payment, ask.amount, left), reason: ask.reason, method: 'online', reference: payment.reference, requestKey: ask.requestKey, at: await moneyTime(), by: ask.by });
  payment.refundedAmount = round(payment.refundedAmount + ask.amount);
  if (payment.refundedAmount === payment.amount) payment.status = 'refunded';
  await payment.save();
  await Transaction.create({ type: 'refund', amount: ask.amount, category: 'refund', description: `Refund for order ${name(order)}: ${ask.reason}`, order: order._id, paymentMethod: 'online', performedBy: ask.by });
  await recordAudit(null, 'payment.refunded', `Refunded Rs ${ask.amount} online for order ${name(order)}: ${ask.reason}`, { entity: 'order', entityId: order._id, details: { amount: ask.amount, method: 'online' } });
  await afterRefund(order, ask.amount);
};

/**
 * Give money back, from one payment or from several of a split bill. Each part
 * is { paymentId, amount, method, account, reference, drawer }, where `drawer()`
 * finds the cash shift it is paid from. Sending the same `requestKey` again
 * changes nothing.
 */
const refund = async (order, { actor, parts, reason, requestKey }) => {
  assertNotOwn(order, actor);
  const payments = await paymentsReceived(order);
  if (!payments.length) throw httpError(409, 'Nothing has been paid for this order');
  if (requestKey && (payments.some((p) => p.refunds.some((back) => back.requestKey === requestKey)) || await OnlineRefund.exists({ order: order._id, requestKey }))) return;
  let given = 0;
  if (!order.isPaid && order.status !== 'CANCELLED') throw httpError(409, 'Take the rest of the payment or cancel the order before you refund it');
  for (const { paymentId, ...part } of parts) {
    const open = payments.filter((p) => p.refundedAmount < p.amount);
    if (!paymentId && open.length > 1) throw httpError(400, 'This bill was paid in parts. Choose which payment to refund.');
    const payment = paymentId ? payments.find((p) => String(p._id) === paymentId) : open[0] || payments[0];
    if (!payment) throw httpError(404, 'Payment not found');
    given = round(given + await refundPart(order, payment, { ...part, actor, reason, requestKey }));
  }
  if (given) await afterRefund(order, given);
};

module.exports = {
  openTransfer, verifyTransfer, rejectTransfer, resubmitTransfer, switchToCash, recordCash, payInParts, refund, retotal, receiveOnline, finishOnlineRefund, openPayments: livePayments,
};
