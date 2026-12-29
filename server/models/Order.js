const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');
const { ORDER_STATUSES, FAILURE_REASONS } = require('../services/orderRules');

// Someone collecting an order, or a walk-in guest, has no delivery address.
const isForDelivery = function () { return this.orderType === 'delivery'; };

const orderSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    user: {
        type: mongoose.Schema.Types.ObjectId,
        required: function () { return this.source !== 'counter'; }, // walk-in guests have no account
        ref: 'User'
    },
    source: { type: String, enum: ['online', 'counter'], default: 'online' },
    // Dine-in: the table, and its number as it was then.
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'DiningTable' },
    tableLabel: { type: String },
    guests: { type: Number, min: 1 },
    reservation: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation' },
    // Each time dishes were sent to the kitchen. The key makes a repeated tap harmless.
    rounds: [{ _id: false, key: String, at: Date, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' } }],
    lastSentAt: { type: Date },
    mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' }, // its dishes went to this bill
    receiptNumber: { type: String, unique: true, sparse: true }, // given when the order is paid
    orderItems: [
        {
            name: { type: String, required: true },
            qty: { type: Number, required: true },
            image: { type: String, required: true },
            price: { type: Number, required: true }, // of one, with its choices
            optionsPrice: { type: Number }, // the part of price that is choices
            variantName: String,
            notes: { type: String }, // e.g. "no onions, nut allergy"
            product: {
                type: mongoose.Schema.Types.ObjectId,
                required: true,
                ref: 'Product'
            },
            status: {
                type: String,
                enum: ['pending', 'preparing', 'cooking', 'ready', 'served'],
                default: 'pending'
            },
            round: { type: Number, default: 1 },
            ingredientUse: { type: mongoose.Schema.Types.ObjectId, ref: 'DishUse' }, // what one of it took
            stockTaken: { type: Boolean }, // counted dishes: to put back if cancelled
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
    // How long recent orders took: from the quicker ones to the slower ones.
    estimatedFrom: { type: Date },
    estimatedDeliveryTime: { type: Date },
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
    // The zone and its name when it was ordered. None on orders at the one fee.
    deliveryZone: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryZone' },
    deliveryZoneName: { type: String },
    reviewedAt: { type: Date },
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
    // The tax percentages of the day it was ordered. While the bill is open
    // its total is for what was paid plus the rest in the expected way.
    taxRates: { type: new mongoose.Schema({ cash: Number, EasyPaisa: Number, JazzCash: Number, Bank: Number, Online: Number }, { _id: false }) },
    shippingPrice: { type: Number, default: 0.0 },
    // A reward the customer paid for with points. It comes off the dishes, before tax.
    discount: { type: Number, min: 0 },
    reward: { type: new mongoose.Schema({ name: String, points: Number }, { _id: false }) },
    rewardReturned: { type: Boolean }, // its points went back to the customer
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
    paidTax: { type: Number }, // the part of paidAmount that is tax
    stockOnItems: { type: Boolean }, // since stockTaken exists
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
    loyaltyBase: { type: Number }, // the rupees those points were given for
    loyaltyPointsReversed: { type: Number }, // taken back after refunds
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
orderSchema.index({ rider: 1, status: 1, deliveredAt: -1 }); // a rider's own list and counts
// Lists are sorted by both, or the database sorts all orders to show twenty.
orderSchema.index({ createdAt: -1, _id: -1 });
orderSchema.index({ branch: 1, createdAt: -1, _id: -1 });
orderSchema.index({ deliveredAt: 1 }, { sparse: true }); // what was cooked and delivered in a period
orderSchema.index({ readyAt: 1 }, { sparse: true });
orderSchema.index({ table: 1, status: 1 });
orderSchema.index({ 'rounds.key': 1 }, { sparse: true });
orderSchema.index({ isPaid: 1, paymentStatus: 1, paidAt: 1 });

byBranch(orderSchema);

module.exports = mongoose.model('Order', orderSchema);
