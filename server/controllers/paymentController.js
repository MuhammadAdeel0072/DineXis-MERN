const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PaymentConfig = require('../models/PaymentConfig');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const { getAccounts, FIELDS } = require('../services/paymentConfigService');
const { changeOrder, announceUpdate, forCustomer, sameId, cleanText } = require('../services/orderService');
const { verifyTransfer, rejectTransfer, resubmitTransfer, switchToCash, refund } = require('../services/paymentRecordService');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');
const { paymentsInQueue } = require('../services/paymentQueueService');
const { drawerForRefund } = require('../services/shiftService');
const { readAmount } = require('../services/money');
const { ORDER_QUEUES, TRANSFERS } = require('../services/paymentRules');

// @desc    Get payment configuration
// @route   GET /api/payments/config
// @access  Public
const getPaymentConfig = asyncHandler(async (req, res) => {
  res.json({ ...await getAccounts(), online: await require('../services/onlinePaymentService').isAvailable() });
});

// @desc    Update payment configuration. An empty value removes a method.
// @route   PUT /api/payments/config
// @access  Private/Admin
const updatePaymentConfig = asyncHandler(async (req, res) => {
  const changes = {};
  for (const field of FIELDS) {
    if (req.body[field] === undefined) continue;
    if (typeof req.body[field] !== 'string') throw httpError(400, 'Payment details must be text');
    changes[field] = req.body[field].trim().slice(0, 100);
  }
  const before = await getAccounts();
  await runInTransaction(async () => {
    const config = (await PaymentConfig.findOne()) || new PaymentConfig();
    Object.assign(config, changes);
    await config.save();
    const changed = Object.keys(changes).filter((field) => changes[field] !== before[field]);
    if (changed.length) {
      await recordAudit(req.user, 'settings.payment_accounts', 'Changed the accounts customers pay into', {
        entity: 'settings', entityId: 'payments', details: Object.fromEntries(changed.map((f) => [f, { from: before[f], to: changes[f] }])),
      });
    }
  });
  res.json(await getAccounts());
});

const orderRow = (order) => ({
  order: {
    _id: order._id, orderNumber: order.orderNumber, status: order.status, createdAt: order.createdAt, totalPrice: order.totalPrice,
  },
  customer: order.shippingAddress?.fullName || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Guest',
  phone: order.shippingAddress?.phoneNumber,
});

// @desc    Payments, or orders waiting for a check or a refund
// @route   GET /api/payments?status=pending|refund_due|verified|rejected|refunded
const listPayments = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const status = cleanText(req.query.status, 20);
  const paged = (query) => query.skip((page - 1) * limit).limit(limit).lean();
  const queue = ORDER_QUEUES[status];
  let payments;
  let total;
  if (queue) {
    const orders = await paged(Order.find(queue).sort({ createdAt: 1 }).populate('user', 'firstName lastName'));
    total = await Order.countDocuments(queue);
    payments = (await paymentsInQueue(orders, status)).map(({ order, ...payment }) => ({ ...orderRow(order), ...payment }));
  } else {
    if (status && !['verified', 'rejected', 'refunded'].includes(status)) throw httpError(400, 'Unknown payment status');
    const filter = status ? { status } : { status: { $ne: 'pending' } };
    const found = await paged(Payment.find(filter).sort({ _id: -1 }).populate('verifiedBy collectedBy rejectedBy', 'firstName lastName')
      .populate({ path: 'order', select: 'orderNumber status createdAt totalPrice shippingAddress user', populate: { path: 'user', select: 'firstName lastName' } }));
    total = await Payment.countDocuments(filter);
    payments = found.map((p) => ({
      ...orderRow(p.order || {}), _id: p._id, method: p.method, reference: p.reference, amount: p.amount, status: p.status, paidAt: p.paidAt,
      by: p.verifiedBy || p.collectedBy || p.rejectedBy, rejectionReason: p.rejectionReason, refundedAmount: p.refundedAmount, refunds: p.refunds,
    }));
  }
  const counts = {
    pending: await Order.countDocuments(ORDER_QUEUES.pending), refund_due: await Order.countDocuments(ORDER_QUEUES.refund_due),
  };
  res.json({ payments, page, pages: Math.max(1, Math.ceil(total / limit)), total, counts });
});

// @desc    What came in for one order, to choose what to refund
// @route   GET /api/payments/orders/:orderId
const orderPayments = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) throw httpError(404, 'Order not found');
  const payments = await Payment.find({ order: req.params.orderId, live: true, paidAt: { $exists: true } })
    .sort({ part: 1 }).select('method reference amount refundedAmount refundsWaiting status').lean();
  res.json({ payments });
});

const onOrder = (work, view = (order) => order) => asyncHandler(async (req, res) => {
  const input = work.read?.(req) || {};
  const { order } = await changeOrder(req.params.orderId, (loaded) => work.run(loaded, { actor: req.user, ...input }));
  await announceUpdate(order);
  res.json(view(order));
});

const readReason = (req) => {
  const reason = cleanText(req.body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  return reason;
};

// Which payment of a split bill is meant. Not needed when only one can be.
const readPaymentId = ({ paymentId }) => {
  if (paymentId === undefined) return undefined;
  if (typeof paymentId !== 'string' || !mongoose.isValidObjectId(paymentId)) throw httpError(400, 'Unknown payment');
  return paymentId;
};

// @route   POST /api/payments/orders/:orderId/verify {paymentId}
const verifyPayment = onOrder({
  run: verifyTransfer, read: (req) => ({ reference: cleanText(req.body.reference, 200), paymentId: readPaymentId(req.body) }),
});
// @route   POST /api/payments/orders/:orderId/reject
const rejectPayment = onOrder({ run: rejectTransfer, read: (req) => ({ reason: readReason(req), paymentId: readPaymentId(req.body) }) });
// @route   POST /api/payments/orders/:orderId/switch-to-cash
const changeToCash = onOrder({ run: switchToCash, read: (req) => ({ paymentId: readPaymentId(req.body) }) });
const readRefund = (part) => {
  if (!part || typeof part !== 'object') throw httpError(400, 'Enter what to refund');
  const { method, shiftId, account } = part;
  const amount = readAmount(part.amount, 'Enter the amount to refund');
  if (shiftId !== undefined && !mongoose.isValidObjectId(shiftId)) throw httpError(400, 'Unknown cash shift');
  if (!['cash', 'transfer', 'online'].includes(method)) throw httpError(400, 'Refund by cash, transfer or online');
  if (method === 'transfer' && account !== undefined && !TRANSFERS.includes(account)) throw httpError(400, 'Choose EasyPaisa, JazzCash or Bank');
  return { amount, method, shiftId, account, reference: cleanText(part.reference, 200), paymentId: readPaymentId(part) };
};
// @desc    Give money back: one payment, or `parts` for several of a split bill
// @route   POST /api/payments/orders/:orderId/refund {reason, requestId, paymentId, amount, method, ... | parts}
const refundPayment = onOrder({
  // Cash comes out of an open drawer: the one named, or the person's own.
  run: (order, { parts, ...input }) => refund(order, {
    ...input,
    parts: parts.map(({ shiftId, ...part }) => ({ ...part, drawer: part.method === 'cash' ? () => drawerForRefund(input.actor, shiftId) : undefined })),
  }),
  read: (req) => {
    const { parts } = req.body;
    if (parts !== undefined && (!Array.isArray(parts) || !parts.length || parts.length > 20)) throw httpError(400, 'Enter what to refund');
    const requestId = cleanText(req.body.requestId, 100);
    return { parts: (parts || [req.body]).map(readRefund), reason: readReason(req), requestKey: requestId ? `${req.user._id}:${requestId}` : undefined };
  },
});
// @desc    A customer sends the reference of their transfer (again)
// @route   PUT /api/payments/orders/:orderId/reference
const submitReference = onOrder({
  run: async (order, { actor, reference }) => {
    if (!sameId(order.user, actor._id)) throw httpError(404, 'Order not found');
    await resubmitTransfer(order, { reference });
  },
  read: (req) => {
    const reference = cleanText(req.body.reference, 200);
    if (reference.length < 4) throw httpError(400, 'Enter the reference from your payment app');
    return { reference };
  },
}, forCustomer);

module.exports = {
  getPaymentConfig, updatePaymentConfig, listPayments, orderPayments, verifyPayment, rejectPayment, changeToCash, refundPayment, submitReference,
};
