const mongoose = require('mongoose');
const { ORDER_STATUSES, FAILURE_REASONS } = require('../services/orderRules');

// Someone collecting an order, or a walk-in guest, has no delivery address.
const isForDelivery = function () { return this.orderType === 'delivery'; };

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        required: function () { return this.source !== 'counter'; }, // walk-in guests have no account
        ref: 'User'
    },
    source: { type: String, enum: ['online', 'counter'], default: 'online' },
    tableLabel: { type: String },
    receiptNumber: { type: String, unique: true, sparse: true }, // given when the order is paid
    orderItems: [
        {
            name: { type: String, required: true },
            qty: { type: Number, required: true },
            image: { type: String, required: true },
            price: { type: Number, required: true },
            variantName: String,
            notes: { type: String }, // e.g. "no onions, nut allergy"
            product: {
                type: mongoose.Schema.Types.ObjectId,
                required: true,
                ref: 'Product'
            },
            status: {
                type: String,
                enum: ['pending', 'preparing', 'cooking', 'ready'],
                default: 'pending'
            },
            selectedOptions: [
                {
                    groupName: { type: String, required: true },
                    optionName: { type: String, required: true },
                    price: { type: Number, required: true }
                }
            ]
        }
    ],
    orderType: {
        type: String,
        enum: ['dine-in', 'delivery', 'pickup'],
        default: 'delivery' // orders from before types existed say 'dine-in'
    },
    // One per checkout attempt, so a double tap cannot create two orders.
    requestKey: { type: String, unique: true, sparse: true },
    priority: {
        type: String,
        enum: ['normal', 'urgent', 'vip', 'NORMAL', 'URGENT'],
        default: 'normal'
    },
    specialInstructions: { type: String },
    chefFeedback: { type: String },
    estimatedPrepTime: { type: Number, default: 20 }, // in minutes
    actualStartTime: { type: Date },
    deliveryStartTime: { type: Date },
    estimatedDeliveryTime: { type: Date },
    etaMinutes: { type: Number },
    prepTime: { type: Number }, // Actual prep time in minutes
    shippingAddress: {
        fullName: { type: String },
        phoneNumber: { type: String, required: isForDelivery },
        address: { type: String, required: isForDelivery },
        streetAddress: { type: String },
        city: { type: String },
        area: { type: String },
        postalCode: { type: String },
        landmark: { type: String },
        country: { type: String, default: 'Pakistan' },
        lat: { type: Number },
        lng: { type: Number },
    },
    paymentMethod: { type: String, required: true },
    paymentReference: { type: String },
    paymentScreenshot: { type: String }, // URL to screenshot
    paymentResult: {
        id: String,
        status: String,
        update_time: String,
        email_address: String,
    },
    itemsPrice: { type: Number, default: 0.0 },
    taxPrice: { type: Number, default: 0.0 },
    shippingPrice: { type: Number, default: 0.0 },
    totalPrice: { type: Number, required: true, default: 0.0 },
    isPaid: { type: Boolean, required: true, default: false },
    paidAt: { type: Date },
    // Kept in step with the Payment record by paymentRecordService. Missing on
    // orders from before payments were recorded.
    paymentStatus: { type: String, enum: ['unpaid', 'pending', 'partly_paid', 'verified', 'rejected', 'partly_refunded', 'refunded'] },
    paymentNote: { type: String }, // why a transfer was rejected
    // What came in so far. Less than the total while a part of a split bill is
    // missing. Not on orders paid before bills could be split.
    paidAmount: { type: Number },
    refundedAmount: { type: Number, default: 0 },
    status: {
        type: String,
        enum: ORDER_STATUSES,
        default: 'PENDING'
    },
    statusHistory: [
        {
            status: String,
            timestamp: { type: Date, default: Date.now },
            by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            role: String,
            reason: String
        }
    ],
    preparationStartTime: { type: Date },
    preparationEndTime: { type: Date },
    readyAt: { type: Date },
    assignedAt: { type: Date },
    acceptedAt: { type: Date },
    pickedUpAt: { type: Date },
    arrivedAt: { type: Date },
    deliveredAt: { type: Date },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelReason: { type: String },
    orderNumber: { type: String, unique: true },
    isSubscriptionOrder: { type: Boolean, default: false },
    scheduledFor: { type: Date },
    prepStartAt: { type: Date },
    loyaltyPointsEarned: { type: Number, default: 0 },
    // --- Smart Batching Fields ---
    routeGroupId: { type: String },
    sequenceNumber: { type: Number, default: 0 },
    deliveryClusterId: { type: String },
    estimatedDistance: { type: Number }, // in km
    estimatedTime: { type: Number }, // in minutes
    // ----------------------------
    rider: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    chef: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    riderName: { type: String },
    riderPhone: { type: String },
    deliveryFailures: [{
        reason: { type: String, enum: Object.keys(FAILURE_REASONS), required: true },
        note: { type: String },
        rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        riderName: { type: String },
        at: { type: Date, required: true },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }],
    dispatchReadyAt: { type: Date },
    codAmount: { type: Number },
    codCollected: { type: Boolean, default: false },
    estimatedArrival: { type: Date },
    riderLocation: {
        lat: { type: Number },
        lng: { type: Number },
        updatedAt: { type: Date }
    },
}, {
    timestamps: true
});

// Indexes for performance
orderSchema.index({ status: 1 });
orderSchema.index({ user: 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ isPaid: 1, paymentStatus: 1, paidAt: 1 });

module.exports = mongoose.model('Order', orderSchema);
