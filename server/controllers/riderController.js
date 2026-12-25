const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { emitEvent } = require('../services/socketService');
const { transitionOrder, sameId } = require('../services/orderService');
const { httpError } = require('../services/httpError');
const { 
    calculateDistance, 
    isPointNearRoute, 
    optimizeRouteSequence 
} = require('../services/routeService');

// Ready orders no rider has taken. Pickup and counter orders never leave by rider.
const WAITING_FOR_RIDER = {
    status: { $in: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
    rider: null,
    orderType: { $ne: 'pickup' },
    source: { $ne: 'counter' },
};

// @desc    Get all available orders for riders
// @route   GET /api/rider/available
// @access  Private/Rider
const getAvailableOrders = asyncHandler(async (req, res) => {
    // Only show orders ready for delivery that aren't assigned to anyone yet
    const orders = await Order.find(WAITING_FOR_RIDER)
    .populate('user', 'firstName lastName email')
    .sort({ createdAt: 1 });

    res.json(orders);
});

// @desc    Get smart nearby orders based on route
// @route   GET /api/rider/nearby-orders
// @access  Private/Rider
const getNearbyOrders = asyncHandler(async (req, res) => {
    const { lat, lng } = req.query; // Current rider location
    
    // 1. Get all ready orders
    const readyOrders = await Order.find(WAITING_FOR_RIDER).populate('user', 'firstName lastName email');

    // 2. Get rider's current active mission to check route
    const activeMission = await Order.findOne({
        rider: req.user._id,
        status: { $in: ['ACCEPTED', 'PICKED_UP'] }
    });

    const suggestions = readyOrders.map(order => {
        const orderLoc = { 
            lat: order.shippingAddress.lat || 33.6844, // Fallback to ISB
            lng: order.shippingAddress.lng || 73.0479 
        };
        
        let onRoute = false;
        let dist = calculateDistance(lat, lng, orderLoc.lat, orderLoc.lng);
        
        if (activeMission && activeMission.shippingAddress.lat) {
            const start = { lat: parseFloat(lat), lng: parseFloat(lng) };
            const end = { 
                lat: activeMission.shippingAddress.lat, 
                lng: activeMission.shippingAddress.lng 
            };
            onRoute = isPointNearRoute(start, end, orderLoc, 5); // 5km threshold
        }

        return {
            ...order.toObject(),
            distance: dist.toFixed(2),
            onRoute
        };
    });

    // Sort: onRoute first, then distance
    suggestions.sort((a, b) => {
        if (a.onRoute && !b.onRoute) return -1;
        if (!a.onRoute && b.onRoute) return 1;
        return a.distance - b.distance;
    });

    res.json(suggestions);
});

// @desc    Get current active jobs for the rider
// @route   GET /api/rider/my-orders
// @access  Private/Rider
const getMyOrders = asyncHandler(async (req, res) => {
    const { lat, lng } = req.query;
    
    const orders = await Order.find({
        rider: req.user._id,
        status: { $in: ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'DELIVERED'] }
    })
    .populate('user', 'firstName lastName email')
    .sort({ deliveredAt: -1, sequenceNumber: 1, updatedAt: -1 });

    const ordersWithDistance = orders.map(order => {
        let dist = null;
        if (lat && lng && order.shippingAddress?.lat) {
            dist = calculateDistance(lat, lng, order.shippingAddress.lat, order.shippingAddress.lng).toFixed(2);
        }
        return {
            ...order.toObject(),
            distance: dist
        };
    });

    res.json(ordersWithDistance);
});

const ownOrder = (req) => (order) => {
    if (!sameId(order.rider, req.user._id)) throw httpError(403, 'This order is not assigned to you');
};

const claim = (req, orderId, to, extra = {}) => transitionOrder(orderId, to, {
    actor: req.user,
    guard: (order) => {
        if (order.rider && !sameId(order.rider, req.user._id)) {
            throw httpError(409, 'Another rider has already taken this order');
        }
    },
    prepare: (order) => {
        order.rider = req.user._id;
        order.riderName = `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim();
        order.riderPhone = req.user.phoneNumber || req.user.phone || '';
        Object.assign(order, extra);
    },
});

// @desc    Add order to current route (Batching)
// @route   POST /api/rider/add-to-route/:orderId
// @access  Private/Rider
const addToRoute = asyncHandler(async (req, res) => {
    const { lat, lng } = req.body; // Rider's current location for optimization
    const onRoute = { rider: req.user._id, status: { $in: ['ACCEPTED', 'PICKED_UP', 'ARRIVED'] } };
    const activeMissions = await Order.find(onRoute);
    if (activeMissions.length >= 6) throw httpError(400, 'Mission Capacity Reached (Max 6 orders)');

    const routeGroupId = activeMissions[0]?.routeGroupId || `ROUTE-${Date.now()}`;
    const { order } = await claim(req, req.params.orderId, 'ACCEPTED', { routeGroupId });

    if (lat && lng) {
        const optimized = optimizeRouteSequence({ lat, lng }, await Order.find(onRoute));
        await Promise.all(optimized.map((o, idx) => Order.updateOne({ _id: o._id }, { $set: { sequenceNumber: idx + 1 } })));
    }
    res.json(order);
});

// @desc    Initial claim of an order (Moves status to ASSIGNED)
// @route   POST /api/rider/claim/:orderId
// @access  Private/Rider
const claimOrder = asyncHandler(async (req, res) => {
    const { order } = await claim(req, req.params.orderId, 'ASSIGNED');
    res.json(order);
});

const riderStep = (to) => asyncHandler(async (req, res) => {
    const { order } = await transitionOrder(req.params.orderId, to, { actor: req.user, guard: ownOrder(req) });
    res.json(order);
});

// @desc    Rider accepts the assignment
const acceptOrder = riderStep('ACCEPTED');
// @desc    Rider picks up order from restaurant
const pickupOrder = riderStep('PICKED_UP');
// @desc    Rider reaches customer location
const arrivedAtDestination = riderStep('ARRIVED');

// @desc    Rider confirms COD collection
const collectCash = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
        res.status(404);
        throw new Error('Order not found');
    }

    if (order.rider?.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Unauthorized collection attempt');
    }
    if (order.status === 'CANCELLED') {
        res.status(400);
        throw new Error('Order is cancelled');
    }

    order.codCollected = true;
    order.isPaid = true;
    order.paidAt = Date.now();
    order.statusHistory.push({ status: 'CASH_COLLECTED', timestamp: Date.now() });

    const updatedOrder = await order.save();
    emitEvent(null, 'orderUpdate', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);
    res.json(updatedOrder);
});

// @desc    Rider confirms delivery
const confirmDelivery = asyncHandler(async (req, res) => {
    const { order } = await transitionOrder(req.params.orderId, 'DELIVERED', {
        actor: req.user,
        guard: ownOrder(req),
        prepare: (loaded) => {
            const isCOD = loaded.paymentMethod?.toLowerCase() === 'cod';
            if (!isCOD || loaded.isPaid) return;
            if (!req.body.cashCollected && !loaded.codCollected) {
                throw httpError(400, 'Cash collection confirmation required for COD');
            }
            loaded.isPaid = true;
            loaded.paidAt = new Date();
            loaded.codCollected = true;
        },
    });
    res.json(order);
});

// @desc    Update rider live location
// @route   POST /api/rider/location
// @access  Private/Rider
const updateRiderLocation = asyncHandler(async (req, res) => {
    const { orderId } = req.body;
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)
        || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400);
        throw new Error('Valid lat/lng are required');
    }
    
    if (orderId) {
        const order = await Order.findById(orderId);
        if (order && order.rider?.toString() === req.user._id.toString()) {
            // Only this field, so a status change at the same moment is not undone.
            await Order.updateOne({ _id: orderId }, { $set: { riderLocation: { lat, lng, updatedAt: new Date() } } });
            
            // Broadcast location to customer and admin
            const payload = { orderId, lat, lng, updatedAt: Date.now() };
            emitEvent(order.user.toString(), 'riderLocationUpdated', payload);
            emitEvent('admin', 'riderLocationUpdated', payload);
        }
    }
    
    res.json({ success: true });
});

// @desc    Get rider performance stats
const getRiderStats = asyncHandler(async (req, res) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const completedToday = await Order.countDocuments({
        rider: req.user._id,
        status: 'DELIVERED',
        deliveredAt: { $gte: today }
    });

    const activeOrdersCount = await Order.countDocuments({
        rider: req.user._id,
        status: { $in: ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'] }
    });

    const totalDeliveries = await Order.countDocuments({
        rider: req.user._id,
        status: 'DELIVERED'
    });

    res.json({
        completedToday,
        activeOrders: activeOrdersCount,
        totalDeliveries
    });
});

module.exports = {
    getAvailableOrders,
    getNearbyOrders,
    getMyOrders,
    addToRoute,
    claimOrder,
    acceptOrder,
    pickupOrder,
    arrivedAtDestination,
    confirmDelivery,
    collectCash,
    getRiderStats,
    updateRiderLocation
};
