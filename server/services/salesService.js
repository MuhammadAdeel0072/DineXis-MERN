// Money received, for reports, the dashboard and closing. A sale counts on the
// day it was paid; a refund on the day it was given back. Meal-plan orders are
// left out: their money comes from the customer's wallet, not at the order.
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const { paymentKind, TRANSFERS } = require('./paymentRules');
const { round } = require('./money');

const within = (range) => (range ? { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) } : null);
const isIn = (date, range) => (!range?.start || date >= range.start) && (!range?.end || date < range.end);

/** The tax inside each refund of a payment. Older refunds did not save it. */
const refundTax = (payment, back) => {
  if (back.tax !== undefined && back.tax !== null) return back.tax;
  return payment.amount ? round((payment.tax || 0) * (back.amount / payment.amount)) : 0;
};
/** The account a refund was paid from. */
const refundAccount = (payment, back) => {
  if (back.method === 'cash') return 'cash';
  if (back.method === 'online') return 'Online';
  return back.account || (TRANSFERS.includes(payment.method) ? payment.method : 'other');
};

/** What was paid and given back in a period. Queries run one by one, so this
 *  also works inside a transaction. */
const moneyMoved = async (range) => {
  const when = within(range);
  const payments = await Payment.find({
    status: { $in: ['verified', 'refunded'] },
    ...(when && { $or: [{ paidAt: when }, { 'refunds.at': when }] }),
  }).lean();
  // Paid before payments were recorded: these have no paymentStatus.
  const oldOrders = await Order.find({
    isPaid: true,
    paymentStatus: null,
    isSubscriptionOrder: { $ne: true },
    ...(when && { $or: [{ paidAt: when }, { paidAt: null, createdAt: when }] }),
  }).select('totalPrice taxPrice paymentMethod paidAt createdAt').lean();

  const paid = []; const refunds = [];
  for (const payment of payments) {
    if (isIn(payment.paidAt, range)) paid.push({ order: payment.order, method: payment.method, amount: payment.amount, tax: payment.tax || 0, at: payment.paidAt, payment });
    for (const back of payment.refunds || []) {
      if (!isIn(back.at, range)) continue;
      refunds.push({ order: payment.order, method: payment.method, account: refundAccount(payment, back), amount: back.amount, tax: refundTax(payment, back), at: back.at, paidAt: payment.paidAt });
    }
  }
  for (const order of oldOrders) {
    paid.push({ order: order._id, method: paymentKind(order), amount: order.totalPrice || 0, tax: order.taxPrice || 0, at: order.paidAt || order.createdAt });
  }
  return { paid, refunds };
};

const summarise = ({ paid, refunds }) => {
  const byMethod = {}; const byAccount = {};
  const row = (method) => (byMethod[method] ||= { count: 0, received: 0, tax: 0, refunds: 0, net: 0 });
  const account = (name) => (byAccount[name] ||= { payments: 0, received: 0, refunds: 0 });
  const add = (into, changes) => { for (const [key, value] of Object.entries(changes)) into[key] = round(into[key] + value); };
  for (const { method, amount, tax } of paid) {
    add(row(method), { count: 1, received: amount, tax, net: amount - tax });
    add(account(method), { payments: 1, received: amount });
  }
  for (const { method, account: name, amount, tax } of refunds) {
    // The tax in a refund is given back too, so it is not lost twice.
    add(row(method), { refunds: amount, tax: -tax, net: tax - amount });
    add(account(name), { refunds: amount });
  }
  const total = (key) => round(Object.values(byMethod).reduce((sum, r) => sum + r[key], 0));
  return {
    byMethod, byAccount, received: total('received'), tax: total('tax'), refunds: total('refunds'), net: total('net'), paidOrders: total('count'),
  };
};

const salesFigures = async (range) => summarise(await moneyMoved(range));

module.exports = { salesFigures, moneyMoved, summarise, refundTax };
