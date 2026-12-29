// The figures the monitor asks for (GET /api/monitor). Numbers, times and order
// numbers only: no names, addresses or amounts.
const Order = require('../models/Order');
const WorkerBeat = require('../models/WorkerBeat');
const FiscalInvoice = require('../models/FiscalInvoice');
const IntegrationJob = require('../models/IntegrationJob');
const IntegrationConnection = require('../models/IntegrationConnection');
const Notification = require('../models/Notification');
const { recent } = require('./requestCount');

const DAY = 24 * 3600 * 1000;

/**
 * Orders of the last two days whose money does not add up: paid without the
 * payments for it, or more or less received than the order says. Paid orders
 * from before payments were recorded (no paymentStatus) have nothing to compare.
 */
const paymentProblems = async (since = new Date(Date.now() - 2 * DAY)) => Order.aggregate([
  { $match: { paidAt: { $gte: since }, isPaid: true, paymentStatus: { $exists: true }, isSubscriptionOrder: { $ne: true } } },
  { $lookup: { from: 'payments', localField: '_id', foreignField: 'order', pipeline: [{ $match: { status: { $in: ['verified', 'refunded'] } } }, { $project: { amount: 1, refundedAmount: 1 } }], as: 'payments' } },
  { $project: {
    orderNumber: 1,
    missing: { $abs: { $subtract: [{ $sum: '$payments.amount' }, { $ifNull: ['$paidAmount', '$totalPrice'] }] } },
    total: { $abs: { $subtract: [{ $ifNull: ['$paidAmount', '$totalPrice'] }, '$totalPrice'] } },
    back: { $abs: { $subtract: [{ $sum: '$payments.refundedAmount' }, { $ifNull: ['$refundedAmount', 0] }] } },
  } },
  { $match: { $or: [{ missing: { $gt: 0.01 } }, { total: { $gt: 0.01 } }, { back: { $gt: 0.01 } }] } },
  { $sort: { _id: 1 } }, { $limit: 100 }, { $project: { orderNumber: 1 } },
]);

const monitorFigures = async () => {
  const [beat, connected, wrong, bills, oldestBill, failed, email] = await Promise.all([
    WorkerBeat.findById('worker').lean(),
    IntegrationConnection.exists({ enabled: true }),
    paymentProblems(),
    FiscalInvoice.countDocuments({ state: { $in: ['waiting', 'held', 'failed', 'unknown'] } }),
    FiscalInvoice.findOne({ state: { $in: ['waiting', 'held', 'failed', 'unknown'] } }).sort({ createdAt: 1 }).select('createdAt').lean(),
    IntegrationJob.countDocuments({ status: { $in: ['failed', 'unknown'] }, nextAt: null }),
    Notification.findOne({ email: { $in: ['waiting', 'sending'] } }).sort({ nextTryAt: 1 }).select('createdAt').lean(),
  ]);
  return {
    // A worker that ran before is expected to go on, also with nothing connected.
    worker: { needed: Boolean(beat || connected), at: beat?.at || null },
    payments: { wrong: wrong.length, first: wrong[0]?.orderNumber || null },
    bills: { waiting: bills, oldest: oldestBill?.createdAt || null },
    jobs: { failed },
    emails: { oldest: email?.createdAt || null },
    errors: recent(),
  };
};

module.exports = { monitorFigures, paymentProblems };
