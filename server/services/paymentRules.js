// How an order's paymentMethod text maps to money. No database here.
const { httpError } = require('./httpError');

const TRANSFERS = ['EasyPaisa', 'JazzCash', 'Bank'];

/** The name to store on an order, for any spelling an app may send. */
const readPaymentMethod = (value) => {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!text || ['cod', 'cash', 'cash on delivery'].includes(text)) return 'cod';
  if (['bank', 'bank transfer'].includes(text)) return 'Bank';
  const known = TRANSFERS.find((name) => name.toLowerCase() === text);
  if (!known) throw httpError(400, 'Unknown payment method');
  return known;
};

const isCash = (order) => ['cod', 'cash', 'cash on delivery'].includes(String(order.paymentMethod).toLowerCase());
const paymentKind = (order) => {
  if (isCash(order)) return 'cash';
  const text = String(order.paymentMethod).toLowerCase();
  if (text.startsWith('bank')) return 'Bank';
  return TRANSFERS.find((name) => name.toLowerCase() === text) || 'other';
};

const referenceKey = (reference) => (reference || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || undefined;

/** Refuse to hand food over before it is paid for. */
const assertPaidBefore = (order, to) => {
  if (order.isPaid || !(order.totalPrice > 0)) return;
  if (isCash(order)) {
    if (to === 'DELIVERED') throw httpError(409, 'The cash for this order has not been recorded');
  } else if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(to)) {
    throw httpError(409, 'The payment for this order has not been verified yet');
  }
};

module.exports = { TRANSFERS, readPaymentMethod, isCash, paymentKind, referenceKey, assertPaidBefore };
