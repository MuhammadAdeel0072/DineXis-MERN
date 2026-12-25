// Money received, for reports and the dashboard. A sale counts on the day it
// was paid; a refund on the day it was given back. Meal-plan orders are left
// out, because their money is counted when the plan is bought.
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const { paymentKind } = require('./paymentRules');

const within = (range) => (range ? { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) } : null);
const isIn = (date, range) => (!range?.start || date >= range.start) && (!range?.end || date < range.end);

const salesFigures = async (range) => {
  const when = within(range);
  const [payments, oldOrders] = await Promise.all([
    Payment.find({
      status: { $in: ['verified', 'refunded'] },
      ...(when && { $or: [{ paidAt: when }, { 'refunds.at': when }] }),
    }).lean(),
    // Paid before payments were recorded: these have no paymentStatus.
    Order.find({
      isPaid: true,
      paymentStatus: null,
      isSubscriptionOrder: { $ne: true },
      ...(when && { $or: [{ paidAt: when }, { paidAt: null, createdAt: when }] }),
    }).select('totalPrice taxPrice paymentMethod').lean(),
  ]);

  const byMethod = {};
  const add = (method, { amount = 0, tax = 0, refunded = 0, count = 0 }) => {
    const row = (byMethod[method] ||= { count: 0, received: 0, tax: 0, refunds: 0, net: 0 });
    row.count += count;
    row.received += amount;
    row.tax += tax;
    row.refunds += refunded;
    row.net += amount - tax - refunded;
  };
  for (const payment of payments) {
    if (isIn(payment.paidAt, range)) add(payment.method, { amount: payment.amount, tax: payment.tax || 0, count: 1 });
    for (const back of payment.refunds || []) {
      if (!isIn(back.at, range)) continue;
      // The tax in a refund is given back too, so it is not lost twice.
      const taxPart = payment.amount ? (payment.tax || 0) * (back.amount / payment.amount) : 0;
      add(payment.method, { refunded: back.amount, tax: -taxPart });
    }
  }
  for (const order of oldOrders) add(paymentKind(order), { amount: order.totalPrice || 0, tax: order.taxPrice || 0, count: 1 });

  const total = (key) => Math.round(Object.values(byMethod).reduce((sum, row) => sum + row[key], 0) * 100) / 100;
  return {
    byMethod, received: total('received'), tax: total('tax'), refunds: total('refunds'), net: total('net'), paidOrders: total('count'),
  };
};

module.exports = { salesFigures };
