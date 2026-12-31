const mongoose = require('mongoose');
const NodeCache = require('node-cache');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Payment = require('../models/Payment');
const Review = require('../models/Review');
const { generateReceipt } = require('../services/pdfService');
const { calculateETA } = require('../services/ETAService');
const { priceOrderItems, computeOrderTotals } = require('../services/pricingService');
const { getSettings } = require('../services/settingsService');
const { checkDelivery, listZones } = require('../services/zoneService');
const { branchForOrder } = require('../services/branchService');
const { readPaymentMethod, isCash, paymentKind, awaitsOnline, ONLINE } = require('../services/paymentRules');
const { priceOptions } = require('../services/menuRules');
const { readReward, spendOn } = require('../services/LoyaltyService');
const online = require('../services/onlinePaymentService');
const { fiscalOf } = require('../services/fiscalService');
const { assertMethodAvailable } = require('../services/paymentConfigService');
const { drawerFor } = require('../services/shiftService');
const { openTransfer, verifyTransfer, recordCash } = require('../services/paymentRecordService');
const {
  createOrder, findRepeated, forCustomer, transitionOrder, changeOrder, announceNewOrder, announceUpdate, sameId, cleanText,
} = require('../services/orderService');
const { normalizeStatus, nextStatuses, canReassign, isDelivery, RIDER_STATUSES } = require('../services/orderRules');
const { httpError } = require('../services/httpError');
const { currentBranch } = require('../services/branchScope');
const { addressForRider } = require('../services/riderService');
const asyncHandler = require('express-async-handler');
const { isOnDutyAs, mayDo } = require('../middleware/authMiddleware');

const validateItems = (orderItems) => {
  if (!Array.isArray(orderItems) || orderItems.length === 0) throw httpError(400, 'No order items provided');
  if (orderItems.length > 100) throw httpError(400, 'Too many order items');
  if (orderItems.some((item) => !item || !mongoose.Types.ObjectId.isValid(item.product))) {
    throw httpError(400, 'One or more order items are missing a valid product');
  }
};

// Clients from before order types send none: those orders are deliveries.
const readOrderType = (value, settings) => {
  if (value === undefined || value === null || value === '' || value === 'delivery') return 'delivery';
  if (value !== 'pickup') throw httpError(400, 'Order type must be delivery or pickup');
  if (!settings.pickupEnabled) throw httpError(400, 'Pickup is not available at the moment');
  return 'pickup';
};

const readAddress = (address, user, delivery, area) => {
  const from = address && typeof address === 'object' ? address : {};
  const phoneNumber = cleanText(from.phoneNumber, 30);
  const street = cleanText(from.address, 500);
  if (!phoneNumber) throw httpError(400, delivery ? 'Phone and Address are required' : 'A phone number is required');
  if (delivery && !street) throw httpError(400, 'Phone and Address are required');
  const fullName = cleanText(from.fullName, 100) || `${user.firstName || ''} ${user.lastName || ''}`.trim();
  if (!delivery) return { fullName, phoneNumber };
  return {
    fullName,
    phoneNumber,
    address: street,
    streetAddress: cleanText(from.streetAddress, 500) || street,
    city: cleanText(from.city, 100),
    area,
    postalCode: cleanText(from.postalCode, 20),
    landmark: cleanText(from.landmark, 200),
  };
};

// What a basket costs, from our own menu, taxes and delivery zones. `problem`
// is why it cannot be ordered like this yet.
const priceBasket = async ({ orderItems, orderType: type, paymentMethod: method, area, branchId, rewardId }, user) => {
  validateItems(orderItems);
  const settings = await getSettings();
  const orderType = readOrderType(type, settings);
  const paymentMethod = readPaymentMethod(method);
  const delivery = orderType === 'delivery';
  const [{ items, itemsPrice }, zones] = await Promise.all([priceOrderItems(orderItems, settings), delivery && listZones()]);
  const place = delivery ? await checkDelivery(area, itemsPrice, settings, zones) : { settings };
  const { branch, problem } = await branchForOrder({ delivery, zone: place.zone, branchId });
  Object.assign(place, { branch, problem: place.problem || problem });
  const reward = await readReward(user, rewardId, itemsPrice);
  const totals = computeOrderTotals(itemsPrice, place.settings || settings, delivery, paymentKind({ paymentMethod }), reward?.value);
  return { items, totals, reward, place, orderType, delivery, paymentMethod };
};

// @desc    What this basket costs now. The order is charged the same way.
// @route   POST /api/orders/quote {orderItems, orderType, area, branchId, paymentMethod}
// @access  Private
const quoteOrder = asyncHandler(async (req, res) => {
  const { items, totals, place, reward } = await priceBasket(req.body, req.user);
  const known = Boolean(place.settings); // without an area there is no delivery fee yet
  res.json({
    items, itemsPrice: totals.itemsPrice, taxPrice: totals.taxPrice, ...(reward && { discount: reward.value, reward }),
    shippingPrice: known ? totals.shippingPrice : null, totalPrice: known ? totals.totalPrice : null, problem: place.problem,
  });
});

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
const addOrderItems = asyncHandler(async (req, res) => {
  const { orderItems, shippingAddress, paymentReference, specialInstructions, requestId, expectedTotal } = req.body;
  // A retry after a lost reply gets its order, even if a dish has sold out since.
  const placed = await findRepeated(req.user, requestId);
  if (placed) return res.json(forCustomer(placed));

  // Prices and totals are recomputed server-side from Product/Deal records
  // (see pricingService). Client-sent item prices, totals and isPaid are
  // ignored: a stale or tampered cart is charged the current menu price shown
  // in the response. paymentReference is kept so a transfer can be verified.
  const { items, totals, reward, place, orderType, delivery, paymentMethod } = await priceBasket({ ...req.body, orderItems, area: shippingAddress?.area }, req.user);
  await assertMethodAvailable(paymentMethod, { online: true });
  if (place.problem) throw httpError(400, place.problem);
  // Nobody pays more, or less, than the total they agreed to.
  if (expectedTotal !== undefined && expectedTotal !== null) {
    if (typeof expectedTotal !== 'number') throw httpError(400, 'expectedTotal must be a number');
    if (expectedTotal !== totals.totalPrice) throw httpError(409, `Prices have changed: your order now comes to Rs. ${totals.totalPrice}. Please check it and confirm again.`);
  }

  const { order, created } = await createOrder({
    orderItems: items,
    user: req.user._id,
    ...(place.branch && { branch: place.branch }),
    orderType,
    specialInstructions: cleanText(specialInstructions, 500),
    shippingAddress: readAddress(shippingAddress, req.user, delivery, place.area),
    ...(place.zone && { deliveryZone: place.zone._id, deliveryZoneName: place.zone.name }),
    paymentMethod,
    paymentStatus: 'unpaid',
    ...totals,
    ...(reward && { reward: { name: reward.name, points: reward.points } }),
    isPaid: false,
    status: 'PENDING',
  }, {
    actor: req.user,
    requestId,
    within: async (draft) => {
      await spendOn(draft);
      if (paymentMethod === ONLINE) await online.begin(draft);
      else if (paymentMethod !== 'cod') await openTransfer(draft, cleanText(paymentReference, 200));
    },
  });

  res.status(created ? 201 : 200).json(forCustomer(order));
  if (!created) return undefined;

  calculateETA(order._id).catch((err) => console.error('ETA Calculation Failure:', err));
  try {
    if (!awaitsOnline(order)) announceNewOrder(order); // otherwise when it is paid
    await Cart.findOneAndDelete({ user: req.user._id });
  } catch (error) {
    console.warn('After-order step failed (non-critical):', error.message);
  }
  return undefined;
});

/** What the tax office answered about this bill, with its code to scan. */
const fiscalFor = async (orderId) => {
  const fiscal = await fiscalOf(orderId);
  return fiscal && { ...fiscal, qr: fiscal.url ? await require('qrcode').toBuffer(fiscal.url, { margin: 1, width: 300, errorCorrectionLevel: 'M' }) : null };
};

// @desc    Get order receipt PDF
// @route   GET /api/orders/:id/receipt
// @access  Private
const getOrderReceipt = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate('user', 'firstName lastName email').lean();

  const ownerId = order?.user?._id?.toString();
  if (order && (ownerId === req.user._id.toString() || mayDo(req, 'orders.view'))) {
    const payments = await Payment.find({ order: order._id, live: true, paidAt: { $exists: true } }).sort({ part: 1 }).select('method amount tendered change').lean();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt-${order.orderNumber}.pdf`);
    generateReceipt(order, res, payments, await getSettings(), { size: req.query.size, fiscal: await fiscalFor(order._id) });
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
  if (order && (ownerId === req.user._id.toString() || isOnDutyAs(req, 'admin', 'chef') || mayDo(req, 'orders.view') || isAssignedRider)) {
    const isTheirs = ownerId === req.user._id.toString();
    const isStaff = isAssignedRider || isOnDutyAs(req, 'admin', 'chef') || mayDo(req, 'orders.view');
    // A customer may call the rider while they are bringing the order.
    const showPhone = isStaff || [...RIDER_STATUSES, 'OUT_FOR_DELIVERY'].includes(order.status);
    const review = isTheirs ? await Review.findOne({ order: order._id, user: req.user._id }).select('rating comment reply repliedAt createdAt').lean() : null;
    // Return a clean structure for the tracking system
    res.json({
      timeline: (order.statusHistory || []).map(({ status, timestamp }) => ({ status, at: timestamp })),
      canCancel: isTheirs && order.status === 'PENDING',
      canReview: isTheirs && order.status === 'DELIVERED' && !review && !order.reviewedAt,
      review: review ? { rating: review.rating, comment: review.comment, reply: review.reply, repliedAt: review.repliedAt, createdAt: review.createdAt } : null,
      itemsPrice: order.itemsPrice,
      taxPrice: order.taxPrice,
      shippingPrice: order.shippingPrice,
      discount: order.discount,
      rewardName: order.reward?.name,
      deliveryZoneName: order.deliveryZoneName,
      estimatedFrom: order.estimatedFrom,
      orderId: order._id,
      orderNumber: order.orderNumber,
      status: order.status,
      estimatedDeliveryTime: order.estimatedDeliveryTime,
      rider: order.rider ? {
        name: `${order.rider.firstName || ''} ${order.rider.lastName || ''}`.trim(),
        phone: showPhone ? order.rider.phoneNumber : undefined
      } : null,
      shippingAddress: isAssignedRider ? addressForRider(order) : order.shippingAddress,
      orderItems: isStaff ? order.orderItems : forCustomer(order).orderItems,
      totalPrice: order.totalPrice,
      isPaid: order.isPaid,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentNote: order.paymentNote,
      refundedAmount: order.refundedAmount,
      orderType: isDelivery(order) ? 'delivery' : order.orderType,
      branch: order.branch,
      specialInstructions: order.specialInstructions,
      cancelReason: order.cancelReason,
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
  const reference = cleanText(req.body.id, 200);
  const { order } = await changeOrder(req.params.id, async (loaded) => {
    if (!isCash(loaded)) return verifyTransfer(loaded, { actor: req.user, reference });
    const shift = loaded.rider ? undefined : await drawerFor(req.user);
    await recordCash(loaded, { actor: req.user, collectedBy: loaded.rider, shift });
    return undefined;
  });
  announceUpdate(order);
  res.json(order);
});

// Managers run orders; a cashier only hands over what is collected in person.
const mayMove = (req, order, to) => {
  if (to === 'CANCELLED') return mayDo(req, 'orders.cancel');
  return mayDo(req, 'orders.manage') || (mayDo(req, 'orders.handover') && to === 'DELIVERED' && !isDelivery(order));
};

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private/Staff
const updateOrderStatus = asyncHandler(async (req, res) => {
  const status = normalizeStatus(req.body.status);
  if (!status) throw httpError(400, 'Invalid order status');
  if (status === 'CANCELLED') return cancelOrder(req, res); // needs its permission and a reason
  if (status === 'DELIVERY_FAILED') throw httpError(400, 'Report a failed delivery with its reason');

  const { order, changed } = await transitionOrder(req.params.id, status, {
    actor: req.user,
    reason: cleanText(req.body.reason, 300),
    guard: (loaded) => {
      if (!mayMove(req, loaded, status)) throw httpError(403, 'Your role does not allow this step');
      if (['ASSIGNED', 'ACCEPTED'].includes(status) && !loaded.rider) throw httpError(400, 'Choose a rider for this order');
    },
    via: status === 'READY_FOR_DELIVERY' ? ['PREPARING'] : [],
    prepare: async (loaded) => {
      if (status !== 'DELIVERED' || loaded.isPaid || !isCash(loaded)) return;
      if (loaded.table) throw httpError(409, 'Take the payment for this table first');
      // A rider's cash is settled later; other cash goes into a drawer now.
      await recordCash(loaded, { actor: req.user, collectedBy: loaded.rider, shift: loaded.rider ? undefined : await drawerFor(req.user) });
    },
  });

  if (changed) {
    if (!['DELIVERED', 'CANCELLED'].includes(status)) {
      calculateETA(order._id).catch((err) => console.error('ETA Recalculation Failure:', err));
    }
  }
  res.json(order);
});

// @desc    Cancel an order
// @route   POST /api/orders/:id/cancel
// @access  Private: the customer before the restaurant starts, or an admin
const cancelOrder = asyncHandler(async (req, res) => {
  const reason = cleanText(req.body.reason, 300);
  const staff = mayDo(req, 'orders.cancel');
  // Taking money and then voiding the bill needs two people. An owner may be
  // the only one there.
  const assertNotOwnPayment = async (order) => {
    if (req.user.role === 'admin' || !(order.isPaid || order.paidAmount > 0)) return;
    if (await Payment.exists({ order: order._id, live: true, $or: [{ collectedBy: req.user._id }, { verifiedBy: req.user._id }] })) {
      throw httpError(403, 'You took the payment for this order, so someone else must cancel it');
    }
  };
  if (staff && reason.length < 3) throw httpError(400, 'Please give a reason for cancelling');

  const { order } = await transitionOrder(req.params.id, 'CANCELLED', {
    actor: req.user,
    reason: reason || 'Cancelled by the customer',
    guard: async (loaded) => {
      if (staff) return assertNotOwnPayment(loaded);
      if (!sameId(loaded.user, req.user._id)) throw httpError(404, 'Order not found');
      if (!['PENDING', 'CANCELLED'].includes(loaded.status)) {
        throw httpError(409, 'The restaurant has already started this order. Please call to cancel it.');
      }
      return undefined;
    },
  });
  res.json(staff ? order : forCustomer(order));
});

const FINISHED = ['DELIVERED', 'CANCELLED'];

const MINE_AT_ONCE = 100; // a regular guest has hundreds

// @desc    My orders, newest first: the last 100, or in pages when ?page or ?limit is
//          sent. ?state=active or finished chooses some of them.
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  const { state, page: pageNumber, limit: most } = req.query;
  const filter = { user: req.user._id };
  if (state === 'active') filter.status = { $nin: FINISHED };
  if (state === 'finished') filter.status = { $in: FINISHED };
  const list = Order.find(filter).sort({ createdAt: -1, _id: -1 });
  if (pageNumber === undefined && most === undefined) return res.json({ orders: (await list.limit(MINE_AT_ONCE).lean()).map(forCustomer) });
  const page = Math.max(1, parseInt(pageNumber, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(most, 10) || 10));
  const [orders, total] = await Promise.all([list.skip((page - 1) * limit).limit(limit).lean(), Order.countDocuments(filter)]);
  return res.json({ orders: orders.map(forCustomer), page, pages: Math.max(1, Math.ceil(total / limit)), total });
});

// Names for groups of statuses, as the order screen's tabs use them.
const STATUS_GROUPS = {
  new: ['PENDING', 'RECEIVED'],
  kitchen: ['PREPARING', 'COOKED', 'PACKED'],
  ready: ['READY_FOR_DELIVERY', 'DISPATCHED'],
  failed: ['DELIVERY_FAILED'],
  out: ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY'],
};
const queryText = (value, max = 100) => cleanText(value, max);

const readDate = (value, name) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw httpError(400, `${name} is not a valid date`);
  return date;
};

const readOrderFilter = (query) => {
  const filter = {};
  const wanted = queryText(query.status, 200).split(',').map((s) => s.trim()).filter(Boolean);
  if (wanted.length) {
    const statuses = wanted.flatMap((name) => STATUS_GROUPS[name.toLowerCase()] || normalizeStatus(name) || []);
    if (!statuses.length) throw httpError(400, 'Unknown order status');
    filter.status = { $in: statuses };
  }
  const type = queryText(query.type);
  if (type === 'pickup') filter.orderType = 'pickup';
  else if (type === 'delivery') { filter.orderType = { $ne: 'pickup' }; filter.source = { $ne: 'counter' }; }
  else if (type === 'counter') filter.source = 'counter';
  else if (type === 'collect') filter.$and = [{ $or: [{ orderType: 'pickup' }, { source: 'counter' }] }];
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from && { $gte: readDate(query.from, 'from') }),
      ...(query.to && { $lte: readDate(query.to, 'to') }),
    };
  }
  const search = queryText(query.search);
  if (search) {
    const pattern = { $regex: search.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = ['orderNumber', 'shippingAddress.fullName', 'shippingAddress.phoneNumber'].map((key) => ({ [key]: pattern }));
  }
  return filter;
};

// @desc    Get orders. With ?page or ?limit: { orders, page, pages, total,
//          counts }. Without: a plain list, as before, of the newest ones. All
//          orders of years at once would use up the server's memory.
// @route   GET /api/orders
// @access  Private/Admin
const NEWEST = 500;
const OPEN_STATUSES = Object.values(STATUS_GROUPS).flat();
// Every device asks again after each change. Counting years of orders each time
// would keep the database busy, so a large total may be a minute old.
const totals = new NodeCache({ stdTTL: 60, checkperiod: 120, maxKeys: 1000 });
const countOrders = async (filter) => {
  const key = JSON.stringify([String(currentBranch()), filter]);
  const known = totals.get(key);
  if (known !== undefined) return known;
  const total = await Order.countDocuments(filter);
  if (total > 5000 && totals.keys().length < 1000) totals.set(key, total);
  return total;
};
const getOrders = asyncHandler(async (req, res) => {
  const filter = readOrderFilter(req.query);
  const list = Order.find(filter).populate('user', 'firstName lastName').populate('rider', 'firstName lastName').sort({ createdAt: -1, _id: -1 });
  const withNext = (orders) => orders.map((order) => ({
    ...order,
    nextStatuses: nextStatuses(order).filter((to) => mayMove(req, order, to)),
    mayAssignRider: canReassign(order, 'ASSIGNED') && mayDo(req, 'riders.assign'),
  }));

  if (req.query.page === undefined && req.query.limit === undefined) {
    return res.json(withNext(await list.limit(NEWEST).lean()));
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const [orders, total, byStatus] = await Promise.all([
    list.skip((page - 1) * limit).limit(limit).lean(),
    countOrders(filter),
    Order.aggregate([{ $match: { status: { $in: OPEN_STATUSES } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  const count = (statuses) => byStatus.filter((s) => statuses.includes(s._id)).reduce((sum, s) => sum + s.count, 0);
  return res.json({
    orders: withNext(orders),
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    total,
    counts: Object.fromEntries(Object.entries(STATUS_GROUPS).map(([name, statuses]) => [name, count(statuses)])),
  });
});

// @desc    Move an order up the kitchen's queue
// @route   PATCH /api/orders/:id/priority
const setPriority = asyncHandler(async (req, res) => {
  const { priority } = req.body;
  if (!['normal', 'urgent', 'vip'].includes(priority)) throw httpError(400, 'Priority must be normal, urgent or vip');
  const { order } = await changeOrder(req.params.id, (loaded) => {
    if (['DELIVERED', 'CANCELLED'].includes(loaded.status)) throw httpError(409, 'This order is already finished');
    loaded.priority = priority;
  });
  announceUpdate(order);
  res.json(order);
});

// @desc    Start cooking (Chef)
// @route   PUT /api/orders/:id/start
const startCooking = asyncHandler(async (req, res) => {
  const { order } = await transitionOrder(req.params.id, 'PREPARING', { actor: req.user });
  res.json(order);
});

// @desc    Mark ready (Chef)
// @route   PUT /api/orders/:id/ready
const markReady = asyncHandler(async (req, res) => {
  const { order } = await transitionOrder(req.params.id, 'READY_FOR_DELIVERY', { actor: req.user, via: ['PREPARING'] });
  res.json(order);
});

// @desc    Release a ready order to the riders (Chef)
// @route   PUT /api/orders/:id/dispatch
const dispatchOrder = asyncHandler(async (req, res) => {
  const chefFeedback = cleanText(req.body.chefFeedback, 500);
  const { order } = await transitionOrder(req.params.id, 'DISPATCHED', {
    actor: req.user,
    via: ['PREPARING', 'READY_FOR_DELIVERY'],
    prepare: (loaded) => { if (chefFeedback) loaded.chefFeedback = chefFeedback; },
  });
  res.json(order);
});

// ============================
// 🔁 REORDER FEATURE
// ============================

// @desc    Get user order history (last 5 delivered orders)
// @route   GET /api/orders/user-history
// @access  Private
const canOrder = (product) => product.isAvailable !== false && !(product.trackStock && product.countInStock <= 0);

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
          .select('name price isAvailable trackStock countInStock image')
          .lean();

        if (currentProduct) {
          item.currentPrice = currentProduct.price;
          item.isAvailable = canOrder(currentProduct);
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

  res.json({ orders: orders.map(forCustomer) });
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
      .select('name price isAvailable trackStock countInStock image description category variants variationGroups')
      .lean();

    if (!currentProduct) {
      warnings.push({ name: item.name, reason: 'Item no longer exists in menu' });
      continue;
    }

    const variant = item.variantName && currentProduct.variants?.find((v) => v.name === item.variantName);
    if (!canOrder(currentProduct) || (item.variantName && !variant)) {
      warnings.push({ name: item.name, reason: 'Item is currently unavailable' });
      continue;
    }

    let selectedOptions;
    try {
      selectedOptions = priceOptions(currentProduct, item.selectedOptions);
    } catch {
      warnings.push({ name: item.name, reason: 'Its choices have changed. Please add it from the menu.' });
      continue;
    }

    // Check price change
    const price = (variant ? variant.price : currentProduct.price) + selectedOptions.reduce((sum, option) => sum + option.price, 0);
    if (price !== item.price) {
      warnings.push({
        name: item.name,
        reason: 'Price updated',
        oldPrice: item.price,
        newPrice: price
      });
    }

    // Build cart item with current product data
    cartItems.push({
      product: currentProduct._id.toString(),
      name: currentProduct.name,
      image: currentProduct.image,
      price,
      ...(variant && { variantName: variant.name, selectedVariant: { name: variant.name, price: variant.price, prepTime: variant.prepTime } }),
      qty: item.qty,
      selectedOptions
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
  validateItems,
  addOrderItems,
  quoteOrder,
  getOrderById,
  updateOrderToPaid,
  updateOrderStatus,
  cancelOrder,
  setPriority,
  getMyOrders,
  getOrders,
  getOrderReceipt,
  startCooking,
  markReady,
  dispatchOrder,
  getUserOrderHistory,
  reorderItems
};
