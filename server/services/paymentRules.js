// How an order's paymentMethod text maps to money. No database here.
const { httpError } = require('./httpError');

const TRANSFERS = ['EasyPaisa', 'JazzCash', 'Bank'];
const ONLINE = 'Online'; // on the payment provider's own page; only the provider confirms it
const SPLIT = 'Split'; // the order's method when its bill has several payments

/** The name to store on an order, for any spelling an app may send. */
const readPaymentMethod = (value) => {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!text || ['cod', 'cash', 'cash on delivery'].includes(text)) return 'cod';
  if (['bank', 'bank transfer'].includes(text)) return 'Bank';
  const known = [...TRANSFERS, ONLINE].find((name) => name.toLowerCase() === text);
  if (!known) throw httpError(400, 'Unknown payment method');
  return known;
};

const isCash = (order) => ['cod', 'cash', 'cash on delivery'].includes(String(order.paymentMethod).toLowerCase());
const paymentKind = (order) => {
  if (isCash(order)) return 'cash';
  const text = String(order.paymentMethod).toLowerCase();
  if (text.startsWith('bank')) return 'Bank';
  return [...TRANSFERS, ONLINE].find((name) => name.toLowerCase() === text) || 'other';
};
/** Ordered, but the customer has not finished paying online. Nobody cooks it yet. */
const awaitsOnline = (order) => paymentKind(order) === ONLINE && !order.isPaid;

const referenceKey = (reference) => (reference || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || undefined;

const NOT_CASH = { $not: /^\s*(cod|cash)/i };
// Orders that wait for someone to look at their payment.
const ORDER_QUEUES = {
  // Transfers nobody has checked, including orders from before payments were
  // recorded and cancelled orders whose customer may already have paid.
  pending: {
    isPaid: false,
    paymentMethod: NOT_CASH,
    isSubscriptionOrder: { $ne: true },
    paymentStatus: { $in: ['pending', null] },
    $or: [{ status: { $ne: 'CANCELLED' } }, { paymentStatus: 'pending' }],
  },
  refund_due: {
    $or: [{ isPaid: true }, { paidAmount: { $gt: 0 } }],
    status: 'CANCELLED',
    isSubscriptionOrder: { $ne: true },
    paymentStatus: { $ne: 'refunded' },
    $expr: { $lt: [{ $ifNull: ['$refundedAmount', 0] }, { $ifNull: ['$paidAmount', '$totalPrice'] }] },
  },
};

/** Refuse to hand food over before it is paid for. */
const assertPaidBefore = (order, to) => {
  if (order.isPaid || !(order.totalPrice > 0)) return;
  if (awaitsOnline(order) && to !== 'CANCELLED') throw httpError(409, 'The customer has not finished paying online yet');
  if (isCash(order)) {
    if (to === 'DELIVERED') throw httpError(409, 'The cash for this order has not been recorded');
  } else if (to === 'DELIVERED' && order.paymentStatus === 'partly_paid') {
    throw httpError(409, 'A part of this bill has not been paid yet');
  } else if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(to)) {
    throw httpError(409, 'The payment for this order has not been verified yet');
  }
};

module.exports = { TRANSFERS, ONLINE, SPLIT, awaitsOnline, ORDER_QUEUES, readPaymentMethod, isCash, paymentKind, referenceKey, assertPaidBefore };
