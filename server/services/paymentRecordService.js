// The only code that marks an order paid, rejected or refunded. Functions
// taking a loaded `order` run inside the caller's transaction and leave
// saving that order to the caller.
const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { nextNumber } = require('./numberService');
const { round } = require('./money');
const { isCash, paymentKind, referenceKey, TRANSFERS } = require('./paymentRules');

const name = (order) => `#${order.orderNumber}`;
const livePayment = (order) => Payment.findOne({ order: order._id, live: true });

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
      throw httpError(409, 'This payment reference was already used for another order');
    }
    throw error;
  }
};

const markPaid = async (order, payment, actor) => {
  order.isPaid = true;
  order.paidAt = payment.paidAt;
  order.paymentStatus = 'verified';
  order.paymentNote = undefined;
  // Inside the payment's transaction, so receipts have no gaps.
  order.receiptNumber = `R-${String(await nextNumber('receipt')).padStart(6, '0')}`;
  await Transaction.create({
    type: 'income', amount: payment.amount, category: 'order', description: `Payment for order ${name(order)}`,
    order: order._id, paymentMethod: order.paymentMethod, performedBy: actor?._id, transactionDate: payment.paidAt,
  });
};

/** A new transfer order: the customer says they paid, staff will check. */
const openTransfer = async (order, reference) => {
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
const assertNotOwn = (order, actor) => {
  if (order.user && String(order.user) === String(actor._id)) {
    throw httpError(403, 'Someone else must handle the payment of your own order');
  }
};

const verifyTransfer = async (order, { actor, reference }) => {
  assertOpen(order);
  assertTransfer(order);
  assertNotOwn(order, actor);
  const payment = (await livePayment(order)) || newPayment(order, { reference: order.paymentReference });
  if (reference) payment.reference = reference;
  if (payment.reference) order.paymentReference = payment.reference;
  Object.assign(payment, {
    status: 'verified', referenceKey: referenceKey(payment.reference), paidAt: new Date(), verifiedBy: actor._id,
  });
  await saveUnique(payment);
  await markPaid(order, payment, actor);
  await recordAudit(actor, 'payment.verified', `Verified ${order.paymentMethod} payment of Rs ${payment.amount} for order ${name(order)}`, {
    entity: 'order', entityId: order._id, details: { reference: payment.reference },
  });
};

const closeUnpaid = async (order, { actor, reason }) => {
  const payment = (await livePayment(order)) || newPayment(order, { reference: order.paymentReference });
  Object.assign(payment, {
    status: 'rejected', rejectedAt: new Date(), rejectedBy: actor._id, rejectionReason: reason, live: undefined, referenceKey: undefined,
  });
  await payment.save();
};

const rejectTransfer = async (order, { actor, reason }) => {
  assertOpen(order);
  assertTransfer(order);
  if (order.paymentStatus === 'rejected') throw httpError(409, 'This payment was already rejected');
  await closeUnpaid(order, { actor, reason });
  order.paymentStatus = 'rejected';
  order.paymentNote = reason;
  await recordAudit(actor, 'payment.rejected', `Rejected ${order.paymentMethod} payment for order ${name(order)}: ${reason}`, {
    entity: 'order', entityId: order._id, details: { reference: order.paymentReference },
  });
};

/** The customer corrects their reference, or pays again after a rejection. */
const resubmitTransfer = async (order, { reference }) => {
  assertOpen(order);
  assertTransfer(order);
  if (order.status === 'CANCELLED') throw httpError(409, 'This order was cancelled');
  if (!TRANSFERS.includes(paymentKind(order))) throw httpError(409, 'This order cannot be paid by transfer');
  const payment = await livePayment(order);
  if (!payment) return openTransfer(order, reference);
  payment.reference = reference;
  payment.referenceKey = referenceKey(reference);
  await saveUnique(payment);
  order.paymentReference = reference;
  return undefined;
};

const switchToCash = async (order, { actor }) => {
  assertOpen(order);
  assertTransfer(order);
  if (['CANCELLED', 'DELIVERED'].includes(order.status)) throw httpError(409, 'This order is already finished');
  if (order.paymentStatus !== 'rejected') await closeUnpaid(order, { actor, reason: 'Changed to cash' });
  const before = order.paymentMethod;
  order.paymentMethod = 'cod';
  order.paymentStatus = 'unpaid';
  order.paymentNote = undefined;
  await recordAudit(actor, 'payment.to_cash', `Order ${name(order)} changed from ${before} to cash`, { entity: 'order', entityId: order._id });
};

/** Cash was handed over: to a rider, or at the counter in a cash shift. */
const recordCash = async (order, { actor, collectedBy = actor._id, shift, tendered }) => {
  assertOpen(order);
  if (!isCash(order)) throw httpError(409, 'This order is not paid in cash');
  if (tendered !== undefined && tendered < order.totalPrice) throw httpError(400, 'The cash given is less than the total');
  const payment = newPayment(order, {
    status: 'verified', paidAt: new Date(), collectedBy, shift,
    ...(tendered !== undefined && { tendered, change: round(tendered - order.totalPrice) }),
  });
  await payment.save();
  order.codCollected = true;
  await markPaid(order, payment, actor);
  return payment;
};

/** Orders paid before payments were recorded get their record when needed. */
const paymentOfPaidOrder = async (order) => (await livePayment(order)) || newPayment(order, {
  status: 'verified', reference: order.paymentReference, paidAt: order.paidAt || order.createdAt,
});

const refund = async (order, { actor, amount, reason, method, shift }) => {
  assertNotOwn(order, actor);
  if (!order.isPaid) throw httpError(409, 'Nothing has been paid for this order');
  const payment = await paymentOfPaidOrder(order);
  const left = payment.amount - payment.refundedAmount;
  if (amount > left) throw httpError(409, left > 0 ? `Only Rs ${left} can still be refunded` : 'This order was already refunded in full');
  payment.refunds.push({ amount, reason, method, shift, at: new Date(), by: actor._id });
  payment.refundedAmount += amount;
  if (payment.refundedAmount === payment.amount) payment.status = 'refunded';
  await payment.save();
  order.refundedAmount = payment.refundedAmount;
  order.paymentStatus = payment.status === 'refunded' ? 'refunded' : 'partly_refunded';
  await Transaction.create({
    type: 'refund', amount, category: 'refund', description: `Refund for order ${name(order)}: ${reason}`,
    order: order._id, paymentMethod: method, performedBy: actor._id,
  });
  await recordAudit(actor, 'payment.refunded', `Refunded Rs ${amount} for order ${name(order)}: ${reason}`, {
    entity: 'order', entityId: order._id, details: { amount, method },
  });
};

module.exports = {
  openTransfer, verifyTransfer, rejectTransfer, resubmitTransfer, switchToCash, recordCash, refund,
};
