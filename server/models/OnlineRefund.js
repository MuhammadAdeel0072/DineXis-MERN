const mongoose = require('mongoose');

// A refund asked from the payment provider. It counts in the books only when
// the provider confirms it.
const onlineRefundSchema = new mongoose.Schema({
    online: { type: mongoose.Schema.Types.ObjectId, ref: 'OnlinePayment', required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    state: { type: String, enum: ['waiting', 'done', 'failed'], default: 'waiting' },
    // What the provider still held before we asked, to tell after a timeout
    // whether the refund happened.
    balanceBefore: { type: Number },
    askedAt: { type: Date },
    error: { type: String },
    requestKey: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true
});

onlineRefundSchema.index({ order: 1 });
onlineRefundSchema.index({ online: 1, state: 1 });

module.exports = mongoose.model('OnlineRefund', onlineRefundSchema);
