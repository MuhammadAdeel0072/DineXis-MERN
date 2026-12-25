const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const LoyaltyTransaction = require('../models/Loyalty');
const Cart = require('../models/Cart');
const { generateReceipt } = require('../services/pdfService');
const { emitEvent } = require('../services/socketService');
const { deductStock } = require('../services/inventoryService');
const { calculateETA } = require('../services/ETAService');
const { awardPoints } = require('../services/LoyaltyService');
const Transaction = require('../models/Transaction');
const { priceOrderItems, computeOrderTotals } = require('../services/pricingService');
const asyncHandler = require('express-async-handler');
const { isOnDutyAs } = require('../middleware/authMiddleware');

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
const addOrderItems = asyncHandler(async (req, res) => {
  const {
    orderItems = [],
    shippingAddress = {},
    paymentMethod = 'cod',
    paymentReference = ''
  } = req.body;

  if (!orderItems || !Array.isArray(orderItems) || orderItems.length === 0) {
    res.status(400);
    throw new Error('No order items provided');
  }
  if (orderItems.length > 100) {
    res.status(400);
    throw new Error('Too many order items');
  }
  for (const item of orderItems) {
    if (!item || !mongoose.Types.ObjectId.isValid(item.product)) {
      res.status(400);
      throw new Error('One or more order items are missing a valid product');
    }
  }
  if (!shippingAddress || typeof shippingAddress !== 'object'
      || typeof shippingAddress.phoneNumber !== 'string' || !shippingAddress.phoneNumber.trim()
      || typeof shippingAddress.address !== 'string' || !shippingAddress.address.trim()) {
    res.status(400);
    throw new Error('Phone and Address are required');
  }
  if (!req.user) {
    res.status(401);
    throw new Error('Authentication required for order placement');
  }

  // Prices and totals are recomputed server-side from Product/Deal records
  // (see pricingService). Client-sent item prices, itemsPrice/taxPrice/
  // shippingPrice/totalPrice and isPaid are ignored: a stale or tampered
  // cart is charged the current menu price shown in the response, and an
  // order is only marked paid by an admin (PUT /:id/pay), by the rider
  // collecting COD, or by admin status update to DELIVERED for COD.
  // paymentReference is kept so an admin can verify a manual transfer.
  const { items, itemsPrice } = await priceOrderItems(orderItems);
  const totals = computeOrderTotals(itemsPrice);

  const orderNumber = `DX-${Math.floor(100000 + Math.random() * 899999)}`;
  const order = new Order({
    orderItems: items,
    user: req.user._id,
    shippingAddress: {
      fullName: typeof shippingAddress.fullName === 'string' && shippingAddress.fullName.trim()
        ? shippingAddress.fullName.trim().slice(0, 100)
        : (req.user.firstName + ' ' + (req.user.lastName || '')).trim(),
      phoneNumber: shippingAddress.phoneNumber.trim().slice(0, 30),
      address: shippingAddress.address.trim().slice(0, 500),
      streetAddress: typeof shippingAddress.streetAddress === 'string'
        ? shippingAddress.streetAddress.slice(0, 500) : shippingAddress.address.trim().slice(0, 500),
      city: typeof shippingAddress.city === 'string' ? shippingAddress.city.slice(0, 100) : 'isb',
      area: typeof shippingAddress.area === 'string' ? shippingAddress.area.slice(0, 100) : 'isb',
      postalCode: typeof shippingAddress.postalCode === 'string' ? shippingAddress.postalCode.slice(0, 20) : '44000',
      landmark: typeof shippingAddress.landmark === 'string' ? shippingAddress.landmark.slice(0, 200) : '',
    },
    paymentMethod: typeof paymentMethod === 'string' && paymentMethod.trim()
      ? paymentMethod.trim().slice(0, 50) : 'cod',
    itemsPrice: totals.itemsPrice,
    taxPrice: totals.taxPrice,
    shippingPrice: totals.shippingPrice,
    totalPrice: totals.totalPrice,
    paymentReference: typeof paymentReference === 'string' ? paymentReference.trim().slice(0, 200) : '',
    isPaid: false,
    paidAt: null,
    orderNumber,
    status: 'PENDING',
    statusHistory: [{ status: 'PENDING', timestamp: Date.now() }]
  });

  const createdOrder = await order.save();

  calculateETA(createdOrder._id).catch(err => console.error('ETA Calculation Failure:', err));
  res.status(201).json(createdOrder);

  try {
    await awardPoints(req.user._id, totals.totalPrice);
    emitEvent('kitchen', 'NEW_ORDER', createdOrder);
    emitEvent(null, 'newOrder', createdOrder);
    await Cart.findOneAndDelete({ user: req.user._id });
  } catch (loyaltyError) {
    console.warn('Loyalty Sync Protocol Jammed (Non-critical):', loyaltyError.message);
  }
});

// @desc    Get order receipt PDF
// @route   GET /api/orders/:id/receipt
// @access  Private
const getOrderReceipt = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate('user', 'firstName lastName email').lean();

  const ownerId = order?.user?._id?.toString();
  if (order && (ownerId === req.user._id.toString() || isOnDutyAs(req, 'admin'))) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt-${order.orderNumber}.pdf`);
    generateReceipt(order, res);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate('user', 'firstName lastName email')
    .populate('rider', 'firstName lastName phoneNumber')
    .lean();

  const ownerId = order?.user?._id?.toString();
  const isAssignedRider = isOnDutyAs(req, 'rider', 'admin') && order?.rider?._id?.toString() === req.user._id.toString();
  if (order && (ownerId === req.user._id.toString() || isOnDutyAs(req, 'admin', 'chef') || isAssignedRider)) {
    // Return a clean structure for the tracking system
    res.json({
      orderId: order._id,
      orderNumber: order.orderNumber,
      status: order.status,
      estimatedDeliveryTime: order.estimatedDeliveryTime,
      rider: order.rider ? {
        name: `${order.rider.firstName} ${order.rider.lastName}`,
        phone: order.rider.phoneNumber
      } : null,
      shippingAddress: order.shippingAddress,
      orderItems: order.orderItems,
      totalPrice: order.totalPrice,
      isPaid: order.isPaid,
      createdAt: order.createdAt
    });
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Mark order paid after verifying a manual payment
// @route   PUT /api/orders/:id/pay
// @access  Private/Admin (customers cannot mark their own order paid)
const updateOrderToPaid = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);

  if (order && req.user.role === 'admin') {
    order.isPaid = true;
    order.paidAt = Date.now();
    if (typeof req.body.id === 'string' && req.body.id.trim()) {
      order.paymentReference = req.body.id.trim().slice(0, 200);
    }

    const updatedOrder = await order.save();
    res.json(updatedOrder);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private/Staff
const ORDER_STATUSES = [
  'SCHEDULED', 'PENDING', 'RECEIVED', 'PREPARING', 'COOKED', 'PACKED',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'READY_FOR_DELIVERY',
  'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'
];
// The admin panel sends lowercase workflow labels; map them onto the
// schema enum (previously every admin status change failed validation).
const STATUS_ALIASES = {
  placed: 'PENDING',
  confirmed: 'RECEIVED',
  preparing: 'PREPARING',
  ready: 'READY_FOR_DELIVERY',
  'out-for-delivery': 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  cancelled: 'CANCELLED',
  canceled: 'CANCELLED',
};
const normalizeOrderStatus = (status) => {
  if (typeof status !== 'string') return null;
  const key = status.trim().toLowerCase();
  if (STATUS_ALIASES[key]) return STATUS_ALIASES[key];
  const upper = status.trim().toUpperCase();
  return ORDER_STATUSES.includes(upper) ? upper : null;
};

const updateOrderStatus = asyncHandler(async (req, res) => {
  const status = normalizeOrderStatus(req.body.status);
  if (!status) {
    res.status(400);
    throw new Error('Invalid order status');
  }
  const order = await Order.findById(req.params.id);

  if (order) {
    order.status = status;
    order.statusHistory.push({ status });

    if (status === 'DELIVERED') {
      order.deliveredAt = Date.now();
      if (order.paymentMethod && order.paymentMethod.toLowerCase() === 'cod') {
        order.isPaid = true;
        order.paidAt = Date.now();
      }
      awardPoints(order.user, order.totalPrice).catch(err => console.error('Loyalty Award Failure:', err));
    }

    const updatedOrder = await order.save();

    if (status === 'RECEIVED' || status === 'PREPARING') {
        deductStock(order.orderItems).catch(err => console.error('Stock Deduction Failure:', err));
    }

    if (status === 'DELIVERED') {
        Transaction.create({
            type: 'income',
            amount: order.totalPrice,
            category: 'order',
            description: `Revenue from Order #${order.orderNumber}`,
            order: order._id,
            paymentMethod: order.paymentMethod
        }).catch(err => console.error('Financial Ledger Error:', err));
    }

    if (!['DELIVERED', 'CANCELLED'].includes(status)) {
        calculateETA(order._id).catch(err => console.error('ETA Recalculation Failure:', err));
    }

    emitEvent(order.user.toString(), 'orderStatusUpdated', {
      orderId: order._id,
      status: order.status,
      orderNumber: order.orderNumber,
      estimatedDeliveryTime: order.estimatedDeliveryTime
    });
    emitEvent(null, 'adminAction', { type: 'orderStatusUpdated', orderId: order._id, status: order.status });

    res.json(updatedOrder);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  console.log('Order Route Hit (MyOrders)');
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ orders });
});

// @desc    Get all orders
// @route   GET /api/orders
// @access  Private/Admin or Chef
const getOrders = asyncHandler(async (req, res) => {
  console.log('Order Route Hit (Admin/Chef Orders)');
  const filter = {};
  if (typeof req.query.status === 'string' && req.query.status) {
    filter.status = normalizeOrderStatus(req.query.status) || req.query.status;
  }
  
  const orders = await Order.find(filter).populate('user', 'firstName lastName').sort({ createdAt: -1 }).lean();
  res.json(orders);
});

// @desc    Start cooking (Chef)
// @route   PUT /api/orders/:id/start
// @access  Private
const startCooking = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (order && ['DELIVERED', 'CANCELLED'].includes(order.status)) {
    res.status(400);
    throw new Error('Order is already completed or cancelled');
  }
  if (order) {
    order.status = 'PREPARING';
    order.statusHistory.push({ status: 'PREPARING', timestamp: Date.now() });
    order.preparationStartTime = Date.now();
    const updatedOrder = await order.save();
    emitEvent(null, 'orderUpdated', updatedOrder);
    res.json(updatedOrder);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Mark ready (Chef)
// @route   PUT /api/orders/:id/ready
// @access  Private
const markReady = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (order && ['DELIVERED', 'CANCELLED'].includes(order.status)) {
    res.status(400);
    throw new Error('Order is already completed or cancelled');
  }
  if (order) {
    order.status = 'READY_FOR_DELIVERY';
    order.statusHistory.push({ status: 'READY_FOR_DELIVERY', timestamp: Date.now() });
    order.readyAt = Date.now();
    order.dispatchReadyAt = Date.now();
    order.preparationEndTime = Date.now();
    
    const updatedOrder = await order.save();
    
    // Broadcast for real-time sync
    emitEvent(null, 'orderDispatchReady', updatedOrder);
    emitEvent(order.user.toString(), 'orderDispatchReady', updatedOrder);
    emitEvent('rider', 'orderDispatchReady', updatedOrder);
    emitEvent('admin', 'orderUpdate', updatedOrder);
    
    res.json(updatedOrder);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// @desc    Dispatch order (Chef)
// @route   PUT /api/orders/:id/dispatch
// @access  Private
const dispatchOrder = asyncHandler(async (req, res) => {
  const { chefFeedback } = req.body;
  const order = await Order.findById(req.params.id);
  if (order && ['DELIVERED', 'CANCELLED'].includes(order.status)) {
    res.status(400);
    throw new Error('Order is already completed or cancelled');
  }
  if (order) {
    // If chef manually dispatches, it means the order is moving out of the kitchen
    order.status = 'DISPATCHED';
    order.statusHistory.push({ status: 'DISPATCHED', timestamp: Date.now() });
    order.dispatchReadyAt = Date.now();
    
    if (typeof chefFeedback === 'string' && chefFeedback.trim()) {
      order.chefFeedback = chefFeedback.trim().slice(0, 500);
    }
    
    const updatedOrder = await order.save();
    
    emitEvent(null, 'orderDispatchReady', updatedOrder);
    emitEvent(order.user.toString(), 'orderDispatchReady', updatedOrder);
    emitEvent('rider', 'orderDispatchReady', updatedOrder);
    emitEvent('admin', 'orderUpdate', updatedOrder);
    
    res.json(updatedOrder);
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
});

// ============================
// 🔁 REORDER FEATURE
// ============================

// @desc    Get user order history (last 5 delivered orders)
// @route   GET /api/orders/user-history
// @access  Private
const getUserOrderHistory = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    user: req.user._id,
    status: 'DELIVERED'
  })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  // Enrich with current product availability and pricing
  for (const order of orders) {
    for (const item of order.orderItems) {
      if (item.product) {
        const currentProduct = await Product.findById(item.product)
          .select('name price isAvailable countInStock image')
          .lean();

        if (currentProduct) {
          item.currentPrice = currentProduct.price;
          item.isAvailable = currentProduct.isAvailable && currentProduct.countInStock > 0;
          item.priceChanged = currentProduct.price !== item.price;
          item.currentImage = currentProduct.image;
        } else {
          item.isAvailable = false;
          item.priceChanged = false;
          item.currentPrice = item.price;
        }
      }
    }
  }

  res.json({ orders });
});

// @desc    Reorder items from a previous order
// @route   POST /api/orders/reorder
// @access  Private
const reorderItems = asyncHandler(async (req, res) => {
  const { orderId } = req.body;

  if (!orderId) {
    res.status(400);
    throw new Error('Order ID is required');
  }

  // Find the original order
  const originalOrder = await Order.findOne({
    _id: orderId,
    user: req.user._id
  }).lean();

  if (!originalOrder) {
    res.status(404);
    throw new Error('Order not found');
  }

  const cartItems = [];
  const warnings = [];

  for (const item of originalOrder.orderItems) {
    if (!item.product) {
      warnings.push({ name: item.name, reason: 'Product reference missing' });
      continue;
    }

    const currentProduct = await Product.findById(item.product)
      .select('name price isAvailable countInStock image description category variationGroups')
      .lean();

    if (!currentProduct) {
      warnings.push({ name: item.name, reason: 'Item no longer exists in menu' });
      continue;
    }

    if (!currentProduct.isAvailable || currentProduct.countInStock <= 0) {
      warnings.push({ name: item.name, reason: 'Item is currently unavailable' });
      continue;
    }

    // Check price change
    if (currentProduct.price !== item.price) {
      warnings.push({
        name: item.name,
        reason: 'Price updated',
        oldPrice: item.price,
        newPrice: currentProduct.price
      });
    }

    // Build cart item with current product data
    cartItems.push({
      product: currentProduct._id.toString(),
      name: currentProduct.name,
      image: currentProduct.image,
      price: currentProduct.price,
      qty: item.qty,
      selectedOptions: item.selectedOptions || []
    });
  }

  res.json({
    success: true,
    cartItems,
    warnings,
    originalOrderNumber: originalOrder.orderNumber
  });
});

module.exports = {
  addOrderItems,
  getOrderById,
  updateOrderToPaid,
  updateOrderStatus,
  getMyOrders,
  getOrders,
  getOrderReceipt,
  startCooking,
  markReady,
  dispatchOrder,
  getUserOrderHistory,
  reorderItems
};
