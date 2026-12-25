const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { emitEvent } = require('../services/socketService');
const { transitionOrder } = require('../services/orderService');
const { normalizeStatus } = require('../services/orderRules');
const { httpError } = require('../services/httpError');

// @desc    Get all active orders for the kitchen (confirmed or preparing)
// @route   GET /api/chef/orders
// @access  Private/Chef
const getActiveOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    status: { $in: ['PENDING', 'RECEIVED', 'PREPARING', 'READY_FOR_DELIVERY', 'COOKED', 'PACKED'] }
  })
  .populate('user', 'firstName lastName email')
  .sort({ priority: 1, createdAt: 1 }); // Urgent and VIP first, then FIFO

  res.json(orders);
});

// @desc    Get single order details for chef
// @route   GET /api/chef/orders/:id
// @access  Private/Chef
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate('user', 'firstName lastName email');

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
  .populate('user', 'firstName lastName email')
  .sort({ updatedAt: -1 });

  res.json(orders);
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
  const order = await Order.findById(orderId);

  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }

  if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
    res.status(400);
    throw new Error('Order is already completed or cancelled');
  }

  const item = order.orderItems.id(itemId);
  if (!item) {
    res.status(404);
    throw new Error('Item not found in order');
  }

  item.status = status;

  // Auto-update order status if first item starts being prepared
  if (status === 'preparing' && (order.status === 'confirmed' || order.status === 'placed')) {
    order.status = 'preparing';
    order.preparationStartTime = Date.now();
    order.statusHistory.push({ status: 'preparing', timestamp: Date.now() });
  }

  // Auto-update order to 'READY_FOR_DELIVERY' if all items are 'ready'
  const allReady = order.orderItems.every(i => i.status === 'ready');
  if (allReady && order.status !== 'READY_FOR_DELIVERY') {
    order.status = 'READY_FOR_DELIVERY';
    order.preparationEndTime = Date.now();
    order.readyAt = Date.now();
    order.statusHistory.push({ status: 'READY_FOR_DELIVERY', timestamp: Date.now() });
  }

  const updatedOrder = await order.save();

  // Notify
  emitEvent('kitchen', 'orderUpdate', updatedOrder);
  emitEvent('admin', 'orderUpdate', updatedOrder);
  emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);

  res.json(updatedOrder);
});

// @desc    Get kitchen analytics/stats
// @route   GET /api/chef/stats
// @access  Private/Chef
const getKitchenStats = asyncHandler(async (req, res) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const ordersToday = await Order.find({
    createdAt: { $gte: today }
  });

  const stats = {
    totalToday: ordersToday.length,
    pending: ordersToday.filter(o => o.status === 'PENDING' || o.status === 'PLACED' || o.status === 'CONFIRMED' || o.status === 'confirmed' || o.status === 'placed').length,
    preparing: ordersToday.filter(o => o.status === 'PREPARING' || o.status === 'preparing').length,
    ready: ordersToday.filter(o => o.status === 'READY_FOR_DELIVERY' || o.status === 'ready').length,
    delayed: 0,
    avgPrepTime: 0
  };

  // Calculate delayed orders based on estimatedPrepTime field
  const now = new Date();
  stats.delayed = ordersToday.filter(o => {
    if (o.status === 'ready' || o.status === 'delivered' || o.status === 'cancelled') return false;
    const prepLimit = new Date(o.createdAt.getTime() + (o.estimatedPrepTime || 30) * 60000);
    return now > prepLimit;
  }).length;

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
