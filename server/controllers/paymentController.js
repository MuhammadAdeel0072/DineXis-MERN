const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PaymentConfig = require('../models/PaymentConfig');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const { getAccounts, FIELDS } = require('../services/paymentConfigService');
const { changeOrder, announceUpdate, sameId, cleanText } = require('../services/orderService');
const { verifyTransfer, rejectTransfer, resubmitTransfer, switchToCash, refund } = require('../services/paymentRecordService');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');
const { drawerForRefund } = require('../services/shiftService');
const { readAmount } = require('../services/money');
const { paymentKind } = require('../services/paymentRules');

// @desc    Get payment configuration
// @route   GET /api/payments/config
// @access  Public
const getPaymentConfig = asyncHandler(async (req, res) => {
  res.json(await getAccounts());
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

const NOT_CASH = { $not: /^\s*(cod|cash)/i };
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
    isPaid: true, status: 'CANCELLED', isSubscriptionOrder: { $ne: true }, paymentStatus: { $ne: 'refunded' },
  },
};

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
    payments = orders.map((order) => ({
      ...orderRow(order), method: paymentKind(order), reference: order.paymentReference, amount: order.totalPrice,
      refundedAmount: order.refundedAmount || 0, status: status === 'pending' ? 'pending' : order.paymentStatus || 'verified',
    }));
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

const onOrder = (work) => asyncHandler(async (req, res) => {
  const input = work.read?.(req) || {};
  const { order } = await changeOrder(req.params.orderId, (loaded) => work.run(loaded, { actor: req.user, ...input }));
  announceUpdate(order);
  res.json(order);
});

const readReason = (req) => {
  const reason = cleanText(req.body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  return reason;
};

// @route   POST /api/payments/orders/:orderId/verify
const verifyPayment = onOrder({ run: verifyTransfer, read: (req) => ({ reference: cleanText(req.body.reference, 200) }) });
// @route   POST /api/payments/orders/:orderId/reject
const rejectPayment = onOrder({ run: rejectTransfer, read: (req) => ({ reason: readReason(req) }) });
// @route   POST /api/payments/orders/:orderId/switch-to-cash
const changeToCash = onOrder({ run: switchToCash });
// @route   POST /api/payments/orders/:orderId/refund
const refundPayment = onOrder({
  // Cash comes out of an open drawer: the one named, or the person's own.
  run: async (order, { shiftId, ...input }) => refund(order, {
    ...input, shift: input.method === 'cash' ? await drawerForRefund(input.actor, shiftId) : undefined,
  }),
  read: (req) => {
    const { method, shiftId } = req.body;
    const amount = readAmount(req.body.amount, 'Enter the amount to refund');
    if (shiftId !== undefined && !mongoose.isValidObjectId(shiftId)) throw httpError(400, 'Unknown cash shift');
    if (!['cash', 'transfer'].includes(method)) throw httpError(400, 'Refund by cash or transfer');
    return { amount, method, shiftId, reason: readReason(req) };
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
});

module.exports = {
  getPaymentConfig, updatePaymentConfig, listPayments, verifyPayment, rejectPayment, changeToCash, refundPayment, submitReference,
};
