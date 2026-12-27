const Subscription = require('../models/Subscription');
const User = require('../models/User');
const Order = require('../models/Order');
const asyncHandler = require('express-async-handler');
const { isOnDutyAs } = require('../middleware/authMiddleware');
const { emitEvent } = require('../services/socketService');
const { priceSchedule } = require('../services/pricingService');

// Weeks per duration label, mirroring the storefront PlanEditor totals.
const DURATION_WEEKS = { '1 Week': 1, '2 Weeks': 2, '1 Month': 4, '2 Months': 8 };

// @desc    Get all subscriptions (Admin Only)
// @route   GET /api/subscriptions/admin/all
// @access  Private/Admin
const getAllSubscriptions = asyncHandler(async (req, res) => {
    const subscriptions = await Subscription.find({})
        .populate('user', 'firstName lastName email phoneNumber')
        .populate('schedule.items.product')
        .sort({ createdAt: -1 });
    res.json(subscriptions);
});

// @desc    Get subscription by ID
// @route   GET /api/subscriptions/:id
// @access  Private
const getSubscriptionById = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id).populate('schedule.items.product');
    if (subscription && (subscription.user.toString() === req.user._id.toString() || isOnDutyAs(req, 'admin'))) {
        res.json(subscription);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

// @desc    Create a new subscription
// @route   POST /api/subscriptions
// @access  Private
const createSubscription = asyncHandler(async (req, res) => {
    const { 
        schedule, 
        duration, 
        customerName, 
        email, 
        phone, 
        address, 
        totalPrice,
        mealsPerDay,
        deliveryDays,
        deliveryTime
    } = req.body;

    if (!Array.isArray(schedule) || schedule.length === 0 || schedule.length > 7
        || schedule.some(s => !s || !Array.isArray(s.items) || s.items.length > 50)) {
        res.status(400);
        throw new Error('Please provide a schedule');
    }
    if (!DURATION_WEEKS[duration]) {
        res.status(400);
        throw new Error('Invalid plan duration');
    }
    // Item prices and totalPrice are recomputed from Product records;
    // client-sent amounts are ignored (see pricingService).
    const priced = await priceSchedule(schedule);
    const serverTotalPrice = priced.weeklyTotal * DURATION_WEEKS[duration];

    // Duration mapping
    const durationDays = {
        '1 Week': 7,
        '2 Weeks': 14,
        '1 Month': 30,
        '2 Months': 60
    };

    const days = durationDays[duration] || 7;
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(startDate.getDate() + days);

    const subscription = new Subscription({
        user: req.user._id,
        customerName: customerName || `${req.user.firstName} ${req.user.lastName}`,
        email: email || req.user.email,
        phone: phone || req.user.phoneNumber,
        address: address || 'Profile Address',
        duration,
        mealsPerDay,
        deliveryDays,
        deliveryTime,
        schedule: priced.schedule.map(s => ({
            day: s.day,
            time: s.time,
            items: s.items
        })),
        startDate,
        endDate,
        remainingDays: days,
        totalPrice: serverTotalPrice,
        paymentStatus: 'PENDING',
        status: 'PENDING',
        historyLogs: [{
            action: 'CREATED',
            note: `Plan created for ${duration}. Awaiting payment.`,
            performedBy: 'Customer'
        }]
    });

    const createdSubscription = await subscription.save();
    
    // Notify client about pending plan
    emitEvent(req.user._id.toString(), 'subscription_created', createdSubscription);
    
    res.status(201).json(createdSubscription);
});

// @desc    Confirm payment and activate subscription
// @route   POST /api/subscriptions/:id/activate
// @access  Private
const activateSubscription = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id);

    if (subscription && subscription.user.toString() === req.user._id.toString()) {
        // No payment gateway or manual-payment verification exists yet, so
        // self-activation would grant a paid plan for free. Plans stay
        // PENDING until an admin verifies payment and activates them
        // (PUT /api/subscriptions/admin/:id). Demo/staging may opt back in
        // with ALLOW_UNVERIFIED_SUBSCRIPTION_ACTIVATION=true.
        if (process.env.ALLOW_UNVERIFIED_SUBSCRIPTION_ACTIVATION !== 'true') {
            res.status(403);
            throw new Error('Plan activation requires verified payment. Please contact the restaurant to confirm your payment.');
        }
        if (subscription.status !== 'PENDING') {
            res.status(400);
            throw new Error('Only pending plans can be activated');
        }

        subscription.status = 'ACTIVE';
        subscription.paymentStatus = 'PAID';
        subscription.historyLogs.push({
            action: 'ACTIVATED',
            note: 'Payment confirmed. Plan is now active.',
            performedBy: 'System'
        });

        const updated = await subscription.save();
        
        // Notify Client & Admin
        emitEvent(subscription.user.toString(), 'subscription_paid', updated);
        emitEvent('admin', 'subscription_created', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Plan not found');
    }
});

// @desc    Admin Update Subscription
// @route   PUT /api/subscriptions/admin/:id
// @access  Private/Admin
const adminUpdateSubscription = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id);

    if (subscription) {
        const {
            duration,
            status,
            mealsPerDay,
            deliveryDays,
            deliveryTime,
            remainingDays,
            endDate,
            paymentStatus
        } = req.body;

        if (status !== undefined
            && !['PENDING', 'ACTIVE', 'PAUSED', 'COMPLETED', 'EXPIRED', 'CANCELLED'].includes(status)) {
            res.status(400);
            throw new Error('Invalid subscription status');
        }

        if (duration) subscription.duration = duration;
        if (mealsPerDay) subscription.mealsPerDay = mealsPerDay;
        if (deliveryTime) subscription.deliveryTime = deliveryTime;
        if (deliveryDays) subscription.deliveryDays = deliveryDays;
        if (paymentStatus !== undefined) {
            if (!['PENDING', 'PAID', 'FAILED'].includes(paymentStatus)) {
                res.status(400);
                throw new Error('Invalid payment status');
            }
            subscription.paymentStatus = paymentStatus;
        }
        if (remainingDays !== undefined) subscription.remainingDays = remainingDays;
        if (endDate) subscription.endDate = new Date(endDate);

        if (status && status !== subscription.status) {
            subscription.status = status;
            subscription.historyLogs.push({
                action: 'STATUS_CHANGE',
                note: `Status updated to ${status}`,
                performedBy: 'Admin'
            });
        }

        const updated = await subscription.save();
        
        // Sync with Client
        emitEvent(subscription.user.toString(), 'subscription_updated', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

// @desc    Pause subscription
// @route   PUT /api/subscriptions/:id/pause
// @access  Private
const pauseSubscription = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id);

    if (subscription && (subscription.user.toString() === req.user._id.toString() || isOnDutyAs(req, 'admin'))) {
        if (subscription.status !== 'ACTIVE') {
            res.status(400);
            throw new Error('Only active subscriptions can be paused');
        }

        subscription.status = 'PAUSED';
        subscription.pausedAt = new Date();
        subscription.historyLogs.push({
            action: 'PAUSED',
            note: 'Subscription paused temporarily',
            performedBy: req.user.role === 'admin' ? 'Admin' : 'Customer'
        });

        const updated = await subscription.save();
        
        emitEvent(subscription.user.toString(), 'subscription_paused', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

// @desc    Resume subscription
// @route   PUT /api/subscriptions/:id/resume
// @access  Private
const resumeSubscription = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id);

    if (subscription && (subscription.user.toString() === req.user._id.toString() || isOnDutyAs(req, 'admin'))) {
        if (subscription.status !== 'PAUSED') {
            res.status(400);
            throw new Error('Only paused subscriptions can be resumed');
        }

        // Recalculate end date based on remaining days
        const newEndDate = new Date();
        newEndDate.setDate(newEndDate.getDate() + subscription.remainingDays);
        
        subscription.status = 'ACTIVE';
        subscription.endDate = newEndDate;
        subscription.resumedAt = new Date();
        subscription.historyLogs.push({
            action: 'RESUMED',
            note: `Subscription resumed. New end date: ${newEndDate.toLocaleDateString()}`,
            performedBy: req.user.role === 'admin' ? 'Admin' : 'Customer'
        });

        const updated = await subscription.save();

        emitEvent(subscription.user.toString(), 'subscription_resumed', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

// @desc    Cancel subscription
// @route   PUT /api/subscriptions/:id/cancel
// @access  Private
const cancelSubscription = asyncHandler(async (req, res) => {
    const { reason } = req.body;
    const subscription = await Subscription.findById(req.params.id);

    if (subscription && (subscription.user.toString() === req.user._id.toString() || isOnDutyAs(req, 'admin'))) {
        subscription.status = 'CANCELLED';
        subscription.cancellationReason = reason || 'No reason provided';
        subscription.historyLogs.push({
            action: 'CANCELLED',
            note: `Cancelled: ${reason || 'No reason'}`,
            performedBy: req.user.role === 'admin' ? 'Admin' : 'Customer'
        });

        const updated = await subscription.save();

        emitEvent(subscription.user.toString(), 'subscription_cancelled', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

// @desc    Get user subscriptions
// @route   GET /api/subscriptions
// @access  Private
const getMySubscriptions = asyncHandler(async (req, res) => {
    const subscriptions = await Subscription.find({ user: req.user._id })
        .populate('schedule.items.product');
    res.json(subscriptions);
});

// @desc    Top up wallet
// @route   POST /api/subscriptions/wallet/topup
// @access  Private
const topUpWallet = asyncHandler(async (req, res) => {
    // There is no payment gateway, webhook, or manual-transfer verification
    // behind this endpoint, so crediting the wallet here would be free
    // money (wallet funds pay for subscription orders). Disabled until a
    // verified payment flow exists; demo/staging may opt back in with
    // ALLOW_UNVERIFIED_WALLET_TOPUP=true.
    if (process.env.ALLOW_UNVERIFIED_WALLET_TOPUP !== 'true') {
        res.status(403);
        throw new Error('Wallet top-up requires a verified payment method, which is not available yet. Please contact the restaurant.');
    }
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
        res.status(400);
        throw new Error('Invalid amount');
    }

    const user = await User.findById(req.user._id);
    if (user) {
        user.walletBalance = (user.walletBalance || 0) + amount;
        await user.save();
        res.json({ walletBalance: user.walletBalance });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

// @desc    Update subscription (Client)
// @route   PUT /api/subscriptions/:id
// @access  Private
const updateSubscription = asyncHandler(async (req, res) => {
    const subscription = await Subscription.findById(req.params.id);

    if (subscription && subscription.user.toString() === req.user._id.toString()) {
        const { schedule, deliveryTime, deliveryDays, duration, mealsPerDay } = req.body;

        if (duration !== undefined && !DURATION_WEEKS[duration]) {
            res.status(400);
            throw new Error('Invalid plan duration');
        }
        if (schedule !== undefined) {
            if (!Array.isArray(schedule) || schedule.length === 0 || schedule.length > 7
                || schedule.some(s => !s || !Array.isArray(s.items) || s.items.length > 50)) {
                res.status(400);
                throw new Error('Please provide a schedule');
            }
            const priced = await priceSchedule(schedule);
            subscription.schedule = priced.schedule.map(s => ({ day: s.day, time: s.time, items: s.items }));
            subscription.totalPrice = priced.weeklyTotal
                * DURATION_WEEKS[duration || subscription.duration];
        } else if (duration && duration !== subscription.duration) {
            // Duration-only change: rescale from the stored weekly total.
            const oldWeeks = DURATION_WEEKS[subscription.duration] || 1;
            subscription.totalPrice = (subscription.totalPrice / oldWeeks) * DURATION_WEEKS[duration];
        }
        if (deliveryTime) subscription.deliveryTime = deliveryTime;
        if (deliveryDays) subscription.deliveryDays = deliveryDays;
        if (duration) subscription.duration = duration;
        if (mealsPerDay) subscription.mealsPerDay = mealsPerDay;

        subscription.historyLogs.push({
            action: 'UPDATED',
            note: 'Plan schedule updated by customer',
            performedBy: 'Customer'
        });

        const updated = await subscription.save();
        
        emitEvent(subscription.user.toString(), 'subscription_updated', updated);
        emitEvent('admin', 'subscription_updated', updated);

        res.json(updated);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

module.exports = {
    createSubscription,
    getSubscriptionById,
    getMySubscriptions,
    topUpWallet,
    getAllSubscriptions,
    adminUpdateSubscription,
    pauseSubscription,
    resumeSubscription,
    cancelSubscription,
    updateSubscription,
    activateSubscription
};
