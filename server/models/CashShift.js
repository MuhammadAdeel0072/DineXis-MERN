const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// One person's cash drawer, from opening float to final count.
const cashShiftSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    cashier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // review: closed with a difference that nobody has approved yet.
    status: { type: String, enum: ['open', 'review', 'closed'], default: 'open' },
    openedAt: { type: Date, required: true },
    openingFloat: { type: Number, required: true, min: 0 },
    // Every use of the drawer writes here, so a sale and the closing count
    // cannot both succeed without knowing of each other.
    entries: { type: Number, default: 0 },
    movements: [{
        type: { type: String, enum: ['in', 'out'], required: true },
        amount: { type: Number, required: true },
        reason: { type: String, required: true },
        at: { type: Date, required: true },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense' }
    }],
    closedAt: { type: Date },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // only when someone else counted
    countedCash: { type: Number },
    expectedCash: { type: Number },
    difference: { type: Number }, // counted less expected
    totals: {
        cashSales: Number, settlements: Number, paidIn: Number, paidOut: Number, cashRefunds: Number
    },
    reason: { type: String },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    approvalNote: { type: String }
}, {
    timestamps: true
});

cashShiftSchema.index({ cashier: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
cashShiftSchema.index({ openedAt: -1 });

byBranch(cashShiftSchema);

module.exports = mongoose.model('CashShift', cashShiftSchema);
