const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { transitionOrder, changeOrder, moveOrder, announceStatus, announceUpdate } = require('../services/orderService');
const { normalizeStatus, statusText } = require('../services/orderRules');
const { getSettings } = require('../services/settingsService');
const { businessDate, dayStart } = require('../services/businessDay');
const { httpError } = require('../services/httpError');
const { awaitsOnline } = require('../services/paymentRules');

// The kitchen cooks: it does not need phone numbers, addresses or references.
const KITCHEN_FIELDS = '-shippingAddress.phoneNumber -shippingAddress.address -shippingAddress.lat -shippingAddress.lng -paymentReference';

// Dishes already on the guests' table are no longer the kitchen's concern.
const toCook = (orders) => orders.map((order) => {
  const orderItems = order.orderItems.filter((item) => item.status !== 'served');
  return orderItems.length || !order.orderItems.length ? { ...order, orderItems } : null;
}).filter(Boolean);
const sentAt = (order) => (order.lastSentAt || order.createdAt).getTime();

// @desc    Get all active orders for the kitchen (confirmed or preparing)
// @route   GET /api/chef/orders
// @access  Private/Chef
const getActiveOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    status: { $in: ['PENDING', 'RECEIVED', 'PREPARING', 'READY_FOR_DELIVERY', 'COOKED', 'PACKED'] },
  })
  .select(KITCHEN_FIELDS).populate('user', 'firstName lastName')
  .sort({ createdAt: 1 }).lean();

  // Not while the customer is still paying online. Urgent and VIP first, then the oldest.
  const isNormal = (order) => (['urgent', 'vip'].includes(order.priority?.toLowerCase()) ? 0 : 1);
  res.json(toCook(orders.filter((order) => !awaitsOnline(order))).sort((a, b) => isNormal(a) - isNormal(b)));
});

// @desc    Get single order details for chef
// @route   GET /api/chef/orders/:id
// @access  Private/Chef
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .select(KITCHEN_FIELDS).populate('user', 'firstName lastName');

  if (order) {
    res.json(order);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Get orders ready for pickup/delivery
// @route   GET /api/chef/ready-orders
// @access  Private/Chef
const getReadyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    status: 'READY_FOR_DELIVERY'
  })
  .select(KITCHEN_FIELDS).populate('user', 'firstName lastName')
  .sort({ updatedAt: -1 }).lean();

  res.json(toCook(orders));
});

// @desc    Update order status in the kitchen workflow
// @route   PATCH /api/chef/order/status
// @access  Private/Chef
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { id } = req.body;
  const status = normalizeStatus(req.body.status);
  if (!id || !status) throw httpError(400, 'Order id and status are required');
  if (!['PREPARING', 'READY_FOR_DELIVERY'].includes(status)) {
    throw httpError(403, 'The kitchen can only mark orders as preparing or ready');
  }
  const { order } = await transitionOrder(id, status, {
    actor: req.user,
    via: status === 'READY_FOR_DELIVERY' ? ['PREPARING'] : [],
  });
  res.json(order);
});

// @desc    Update individual item status
// @route   PATCH /api/chef/order/item-status
// @access  Private/Chef
const updateItemStatus = asyncHandler(async (req, res) => {
  const { orderId, itemId, status } = req.body;
  if (!orderId || !itemId || !['pending', 'preparing', 'cooking', 'ready'].includes(status)) {
    res.status(400);
    throw new Error('Order id, item id and a valid item status are required');
  }

  const { order, moved } = await changeOrder(orderId, async (loaded) => {
    const item = loaded.orderItems.id(itemId);
    if (!item) throw httpError(404, 'Item not found in order');
    if (item.status === 'served') throw httpError(409, 'This dish is already on the table');
    if (!['PENDING', 'RECEIVED', 'PREPARING', 'COOKED'].includes(loaded.status)) {
      throw httpError(409, `This order is already ${statusText(loaded.status)}`);
    }
    const before = loaded.status;
    if (status !== 'pending' && ['PENDING', 'RECEIVED'].includes(before)) {
      await moveOrder(loaded, 'PREPARING', { actor: req.user, oneItem: true });
    }
    item.status = status;
    if (loaded.orderItems.every((i) => ['ready', 'served'].includes(i.status))) {
      await moveOrder(loaded, 'READY_FOR_DELIVERY', { actor: req.user });
    }
    return { moved: loaded.status !== before };
  });
  (moved ? announceStatus : announceUpdate)(order);
  res.json(order);
});

// @desc    Get kitchen analytics/stats
// @route   GET /api/chef/stats
// @access  Private/Chef
const getKitchenStats = asyncHandler(async (req, res) => {
  const settings = await getSettings();
  const today = dayStart(businessDate(new Date(), settings), settings);
  const inKitchen = ['PENDING', 'RECEIVED', 'PREPARING', 'COOKED', 'PACKED'];

  const ordersToday = await Order.find({ createdAt: { $gte: today } }).select('readyAt preparationStartTime').lean();
  // Including any left over from yesterday: they are the latest of all.
  const open = await Order.find({ status: { $in: [...inKitchen, 'READY_FOR_DELIVERY'] } }).lean();
  const count = (...statuses) => open.filter((o) => statuses.includes(o.status)).length;

  const now = Date.now();
  const stats = {
    totalToday: ordersToday.length,
    pending: count('PENDING', 'RECEIVED'),
    preparing: count('PREPARING', 'COOKED', 'PACKED'),
    ready: count('READY_FOR_DELIVERY'),
    delayed: open.filter((o) => inKitchen.includes(o.status)
      && now > sentAt(o) + (o.estimatedPrepTime || 30) * 60000).length,
    avgPrepTime: 0
  };

  // Calculate average prep time for completed orders today (in minutes)
  const readyOrdersToday = ordersToday.filter(o => o.readyAt && o.preparationStartTime);
  if (readyOrdersToday.length > 0) {
    const totalTimeMs = readyOrdersToday.reduce((acc, o) => {
      return acc + (new Date(o.readyAt) - new Date(o.preparationStartTime));
    }, 0);
    stats.avgPrepTime = Math.round((totalTimeMs / readyOrdersToday.length) / 60000);
  }

  res.json(stats);
});

module.exports = {
  getActiveOrders,
  getOrderById,
  getReadyOrders,
  updateOrderStatus,
  updateItemStatus,
  getKitchenStats
};
