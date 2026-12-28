const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// Money for one order: one record for each way the guest paid. Only services/paymentRecordService.js writes this.
const paymentSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    method: { type: String, required: true, enum: ['cash', 'EasyPaisa', 'JazzCash', 'Bank', 'Online', 'other'] },
    amount: { type: Number, required: true, min: 0 },
    tax: { type: Number, default: 0 }, // the part of amount that is tax
    status: { type: String, required: true, enum: ['pending', 'verified', 'rejected', 'refunded'] },

    reference: { type: String },
    // The reference without spaces and capitals. Removed when rejected, so a
    // mistyped reference does not block the person who really used it.
    referenceKey: { type: String },
    // True except when rejected. The live payments of an order make up its bill.
    live: { type: Boolean },
    part: { type: Number, default: 1 }, // 2 and up when the bill was split

    paidAt: { type: Date },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    rejectionReason: { type: String },

    // Cash only: who took it and, at the counter, in which cash shift. Cash a
    // rider holds has no settlement yet.
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift' },
    settlement: { type: mongoose.Schema.Types.ObjectId, ref: 'RiderSettlement' },
    tendered: { type: Number },
    change: { type: Number },

    refundedAmount: { type: Number, default: 0 },
    refundsWaiting: { type: Number }, // asked from the payment provider, not confirmed yet
    refunds: [{
        amount: { type: Number, required: true },
        tax: { type: Number }, // the part of amount that is tax
        reason: { type: String, required: true },
        method: { type: String, enum: ['cash', 'transfer', 'online'], required: true },
        account: { type: String, enum: ['EasyPaisa', 'JazzCash', 'Bank'] }, // that a transfer left
        reference: { type: String },
        requestKey: { type: String }, // one per attempt, so a double tap refunds once
        shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift' },
        at: { type: Date, required: true },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    }]
}, {
    timestamps: true
});

// Two people cannot record the same part at once.
paymentSchema.index({ order: 1, part: 1 }, { unique: true, partialFilterExpression: { live: true } });
paymentSchema.index({ method: 1, referenceKey: 1 }, { unique: true, partialFilterExpression: { referenceKey: { $exists: true } } });
paymentSchema.index({ paidAt: 1 });
paymentSchema.index({ 'refunds.at': 1 });
paymentSchema.index({ shift: 1 });
paymentSchema.index({ collectedBy: 1, settlement: 1 });

// Money belongs to the branch that sold the food, whoever records it.
paymentSchema.pre('validate', async function () {
    if (this.isNew && this.branch === undefined) this.branch = (await mongoose.model('Order').findById(this.order).select('branch').lean())?.branch;
});
byBranch(paymentSchema);

module.exports = mongoose.model('Payment', paymentSchema);
