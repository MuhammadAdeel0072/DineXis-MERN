const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// One attempt to pay on the payment provider's page. Only
// services/onlinePaymentService.js writes this. The money itself is a Payment,
// made only after the provider confirmed it.
const onlinePaymentSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' }, // none: a test payment
    isTest: { type: Boolean, default: false },
    connection: { type: mongoose.Schema.Types.ObjectId, ref: 'IntegrationConnection', required: true },
    provider: { type: String, required: true },
    environment: { type: String, enum: ['sandbox', 'production'], required: true },
    reference: { type: String, required: true, unique: true }, // ours, sent to the provider
    tracker: { type: String, unique: true, sparse: true }, // the provider's
    amount: { type: Number, required: true },
    // open: not paid yet. closed: it will not be paid. wrong: paid, but not what
    // we asked for. extra: paid although the order needed no money any more.
    state: { type: String, enum: ['open', 'paid', 'closed', 'wrong', 'extra', 'returned'], default: 'open' },
    providerState: { type: String },
    card: { type: String }, // e.g. "Visa 1111"
    fee: { type: Number },
    net: { type: Number },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    problem: { type: String },
    paidAt: { type: Date },
    checkedAt: { type: Date },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true
});

onlinePaymentSchema.index({ order: 1 }, { unique: true, partialFilterExpression: { state: 'open', order: { $exists: true } } });
onlinePaymentSchema.index({ payment: 1 }, { sparse: true });
onlinePaymentSchema.index({ state: 1, createdAt: -1 });
byBranch(onlinePaymentSchema);

module.exports = mongoose.model('OnlinePayment', onlinePaymentSchema);
