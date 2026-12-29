const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { emitEvent } = require('../services/socketService');
const { transitionOrder, changeOrder, announceUpdate, sameId } = require('../services/orderService');
const { recordCash } = require('../services/paymentRecordService');
const { isCash } = require('../services/paymentRules');
const { httpError } = require('../services/httpError');
const { getSettings } = require('../services/settingsService');
const { businessDate, dayStart } = require('../services/businessDay');
const RiderSettlement = require('../models/RiderSettlement');
const { setRider, addressForRider, failDelivery, cashHeldBy } = require('../services/riderService');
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
    .populate('user', 'firstName lastName')
    .sort({ createdAt: 1 });

    res.json(orders);
});

// @desc    Get smart nearby orders based on route
// @route   GET /api/rider/nearby-orders
// @access  Private/Rider
const getNearbyOrders = asyncHandler(async (req, res) => {
    const { lat, lng } = req.query; // Current rider location
    
    // 1. Get all ready orders
    const readyOrders = await Order.find(WAITING_FOR_RIDER).populate('user', 'firstName lastName');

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

const LAST_DELIVERIES = 50;
// Who did what, and what the office keeps, is not for the rider's phone.
const NOT_FOR_RIDERS = ['by', 'role', 'reason', '_id'].map((key) => `-statusHistory.${key}`).concat('-requestKey', '-stockOnItems', '-taxRates', '-loyaltyPointsEarned', '-orderItems.ingredientUse', '-orderItems.stockTaken').join(' ');

// @desc    Get current active jobs for the rider
// @route   GET /api/rider/my-orders
// @access  Private/Rider
const getMyOrders = asyncHandler(async (req, res) => {
    const { lat, lng } = req.query;
    
    // Everything still to do, and the last deliveries: not those of years.
    const mine = (status) => Order.find({ rider: req.user._id, status }).select(NOT_FOR_RIDERS).populate('user', 'firstName lastName');
    const [delivered, open] = await Promise.all([
        mine('DELIVERED').sort({ deliveredAt: -1 }).limit(LAST_DELIVERIES).lean(),
        mine({ $in: ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'DELIVERY_FAILED'] }).sort({ sequenceNumber: 1, updatedAt: -1 }).lean(),
    ]);
    const orders = [...delivered, ...open];

    const ordersWithDistance = orders.map(order => {
        let dist = null;
        if (lat && lng && order.shippingAddress?.lat) {
            dist = calculateDistance(lat, lng, order.shippingAddress.lat, order.shippingAddress.lng).toFixed(2);
        }
        return {
            ...order,
            shippingAddress: addressForRider(order),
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
        setRider(order, req.user);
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
    const { order } = await changeOrder(req.params.orderId, async (loaded) => {
        ownOrder(req)(loaded);
        if (loaded.isPaid && loaded.codCollected) return; // already recorded
        if (!['PICKED_UP', 'ARRIVED'].includes(loaded.status)) {
            throw httpError(409, 'Cash can be collected only while you are delivering the order');
        }
        await recordCash(loaded, { actor: req.user });
        loaded.statusHistory.push({ status: 'CASH_COLLECTED', timestamp: new Date(), by: req.user._id, role: req.user.role });
    });
    announceUpdate(order);
    res.json(order);
});

// @desc    Rider confirms delivery
const confirmDelivery = asyncHandler(async (req, res) => {
    const { order } = await transitionOrder(req.params.orderId, 'DELIVERED', {
        actor: req.user,
        guard: ownOrder(req),
        prepare: async (loaded) => {
            if (loaded.isPaid || !isCash(loaded)) return;
            if (!req.body.cashCollected) {
                throw httpError(400, 'Cash collection confirmation required for COD');
            }
            await recordCash(loaded, { actor: req.user });
        },
    });
    res.json({ ...order.toObject(), shippingAddress: addressForRider(order) });
});

// @desc    The order could not be handed over
// @route   POST /api/rider/failed/:orderId {reason, note}
const reportFailure = asyncHandler(async (req, res) => {
    res.json(await failDelivery(req.params.orderId, req.body, { actor: req.user, guard: ownOrder(req) }));
});

// @desc    Cash I hold, and what I handed in before
// @route   GET /api/rider/cash
const getMyCash = asyncHandler(async (req, res) => {
    const settlements = await RiderSettlement.find({ rider: req.user._id }).sort({ createdAt: -1 }).limit(20)
        .populate('receivedBy', 'firstName lastName').select('-shift -approvalNote').lean();
    res.json({ ...(await cashHeldBy(req.user._id)), settlements });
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
            if (order.user) emitEvent(order.user.toString(), 'riderLocationUpdated', payload);
            emitEvent('admin', 'riderLocationUpdated', payload);
        }
    }
    
    res.json({ success: true });
});

// @desc    Get rider performance stats
const getRiderStats = asyncHandler(async (req, res) => {
    const settings = await getSettings();
    const today = dayStart(businessDate(new Date(), settings), settings);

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
    reportFailure,
    getMyCash,
    getRiderStats,
    updateRiderLocation
};
