// The payments behind orders that wait for a check or a refund.
const Payment = require('../models/Payment');
const { paymentKind } = require('./paymentRules');
const { round } = require('./money');

/**
 * One row for each payment to act on. Orders from before payments were
 * recorded have one row without an _id.
 */
const paymentsInQueue = async (orders, queue) => {
  const found = await Payment.find({ order: { $in: orders.map((o) => o._id) }, live: true }).sort({ part: 1 }).lean();
  const byOrder = new Map();
  for (const payment of found) byOrder.set(String(payment.order), [...(byOrder.get(String(payment.order)) || []), payment]);
  return orders.flatMap((order) => {
    const payments = byOrder.get(String(order._id));
    if (!payments) {
      return [{ order, method: paymentKind(order), reference: order.paymentReference, amount: order.totalPrice, refundedAmount: order.refundedAmount || 0, status: queue === 'pending' ? 'pending' : 'verified' }];
    }
    return payments
      .filter((p) => (queue === 'pending' ? p.status === 'pending' : p.status === 'verified'))
      .map(({ _id, method, reference, amount, refundedAmount = 0, status }) => ({
        order, _id, method, reference, amount, refundedAmount, status: refundedAmount > 0 ? 'partly_refunded' : status,
      }));
  });
};

/** How many payments wait in a queue, and how much money that is. */
const queueTotals = (rows) => ({ count: rows.length, amount: round(rows.reduce((sum, row) => sum + row.amount - row.refundedAmount, 0)) });

module.exports = { paymentsInQueue, queueTotals };
