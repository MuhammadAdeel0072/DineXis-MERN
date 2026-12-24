const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { emitEvent } = require('../services/socketService');
const { 
    calculateDistance, 
    isPointNearRoute, 
    optimizeRouteSequence 
} = require('../services/routeService');

// @desc    Get all available orders for riders
// @route   GET /api/rider/available
// @access  Private/Rider
const getAvailableOrders = asyncHandler(async (req, res) => {
    // Only show orders ready for delivery that aren't assigned to anyone yet
    const orders = await Order.find({
        status: { $in: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
        rider: { $exists: false }
    })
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
    const readyOrders = await Order.find({
        status: { $in: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
        rider: { $exists: false }
    }).populate('user', 'firstName lastName email');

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

// @desc    Add order to current route (Batching)
// @route   POST /api/rider/add-to-route/:orderId
// @access  Private/Rider
const addToRoute = asyncHandler(async (req, res) => {
    const { lat, lng } = req.body; // Rider's current location for optimization
    const activeMissions = await Order.find({
        rider: req.user._id,
        status: { $in: ['ACCEPTED', 'PICKED_UP', 'ARRIVED'] }
    });

    if (activeMissions.length >= 6) { // Increased capacity to 6 for "One trip should cover as many as possible"
        res.status(400);
        throw new Error('Mission Capacity Reached (Max 6 orders)');
    }

    // Assign to current route group or create new
    const routeGroupId = activeMissions[0]?.routeGroupId || `ROUTE-${Date.now()}`;

    // Atomic claim: only succeeds while the order is still unassigned, so
    // two riders cannot both take the same order.
    const order = await Order.findOneAndUpdate(
        {
            _id: req.params.orderId,
            status: { $in: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
            $or: [{ rider: { $exists: false } }, { rider: null }],
        },
        {
            $set: {
                rider: req.user._id,
                status: 'ACCEPTED',
                routeGroupId,
                acceptedAt: Date.now(),
            },
            $push: { statusHistory: { status: 'ACCEPTED', timestamp: Date.now() } },
        },
        { new: true }
    );
    if (!order) {
        res.status(400);
        throw new Error('Order unavailable for batching');
    }

    // Re-optimize sequence for all orders in this route
    const allRouteOrders = await Order.find({
        rider: req.user._id,
        status: { $in: ['ACCEPTED', 'PICKED_UP', 'ARRIVED'] }
    });

    if (lat && lng) {
        const optimized = optimizeRouteSequence({ lat, lng }, allRouteOrders);
        
        // Update sequence numbers in DB
        await Promise.all(optimized.map((o, idx) => {
            return Order.findByIdAndUpdate(o._id, { sequenceNumber: idx + 1 });
        }));
    }

    emitEvent(null, 'orderUpdate', order);
    res.json(order);
});

// @desc    Initial claim of an order (Moves status to ASSIGNED)
// @route   POST /api/rider/claim/:orderId
// @access  Private/Rider
const claimOrder = asyncHandler(async (req, res) => {
    // Atomic claim: only succeeds while the order is still unassigned.
    const updatedOrder = await Order.findOneAndUpdate(
        {
            _id: req.params.orderId,
            status: { $in: ['READY_FOR_DELIVERY', 'DISPATCHED'] },
            $or: [{ rider: { $exists: false } }, { rider: null }],
        },
        {
            $set: {
                rider: req.user._id,
                riderName: `${req.user.firstName} ${req.user.lastName || ''}`,
                riderPhone: req.user.phoneNumber || req.user.phone || '',
                status: 'ASSIGNED',
                assignedAt: Date.now(),
            },
            $push: { statusHistory: { status: 'ASSIGNED', timestamp: Date.now() } },
        },
        { new: true }
    );
    if (!updatedOrder) {
        res.status(400);
        throw new Error('Mission already assigned or not ready');
    }
    const order = updatedOrder;
    
    // Broadcast to relevant rooms
    emitEvent(null, 'riderAssigned', updatedOrder);
    emitEvent(order.user.toString(), 'riderAssigned', updatedOrder);
    emitEvent('admin', 'orderUpdate', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);

    res.json(updatedOrder);
});

// @desc    Rider accepts the assignment
const acceptOrder = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);

    if (!order || order.rider?.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Unauthorized');
    }

    if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
        res.status(400);
        throw new Error('Order is already completed or cancelled');
    }
    order.status = 'ACCEPTED';
    order.acceptedAt = Date.now();
    order.statusHistory.push({ status: 'ACCEPTED', timestamp: Date.now() });

    const updatedOrder = await order.save();
    emitEvent(null, 'orderUpdate', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);
    res.json(updatedOrder);
});

// @desc    Rider picks up order from restaurant
const pickupOrder = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);

    if (!order || order.rider?.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Unauthorized');
    }

    if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
        res.status(400);
        throw new Error('Order is already completed or cancelled');
    }
    order.status = 'PICKED_UP';
    order.pickedUpAt = Date.now();
    order.statusHistory.push({ status: 'PICKED_UP', timestamp: Date.now() });

    const updatedOrder = await order.save();
    
    emitEvent(null, 'orderOutForDelivery', updatedOrder);
    emitEvent(order.user.toString(), 'orderOutForDelivery', updatedOrder);
    emitEvent('admin', 'orderUpdate', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);
    
    res.json(updatedOrder);
});

// @desc    Rider reaches customer location
const arrivedAtDestination = asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
        res.status(404);
        throw new Error('Order not found');
    }
    if (order.rider?.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Unauthorized');
    }

    if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
        res.status(400);
        throw new Error('Order is already completed or cancelled');
    }
    order.status = 'ARRIVED';
    order.arrivedAt = Date.now();
    order.statusHistory.push({ status: 'ARRIVED', timestamp: Date.now() });

    const updatedOrder = await order.save();
    emitEvent(null, 'orderUpdate', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);
    res.json(updatedOrder);
});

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
    const order = await Order.findById(req.params.orderId);
    if (!order) {
        res.status(404);
        throw new Error('Order not found');
    }
    if (order.rider?.toString() !== req.user._id.toString()) {
        res.status(403);
        throw new Error('Unauthorized');
    }

    if (order.status === 'CANCELLED') {
        res.status(400);
        throw new Error('Order is cancelled');
    }

    const { cashCollected } = req.body;

    const isCOD = order.paymentMethod?.toLowerCase() === 'cod';
    if (isCOD && !cashCollected && !order.codCollected) {
        res.status(400);
        throw new Error('Cash collection confirmation required for COD');
    }

    order.status = 'DELIVERED';
    order.deliveredAt = Date.now();
    order.statusHistory.push({ status: 'DELIVERED', timestamp: Date.now() });

    if (order.paymentMethod === 'cod') {
        order.isPaid = true;
        order.paidAt = Date.now();
        order.codCollected = true;
    }

    const updatedOrder = await order.save();
    
    emitEvent(null, 'orderDelivered', updatedOrder);
    emitEvent(order.user.toString(), 'orderDelivered', updatedOrder);
    emitEvent(order.user.toString(), 'orderUpdate', updatedOrder);
    emitEvent('admin', 'orderUpdate', updatedOrder);
    
    res.json(updatedOrder);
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
            order.riderLocation = {
                lat,
                lng,
                updatedAt: Date.now()
            };
            await order.save();
            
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
