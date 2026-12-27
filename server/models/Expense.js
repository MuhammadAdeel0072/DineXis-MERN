const mongoose = require('mongoose');

const EXPENSE_CATEGORIES = ['Ingredients', 'Salary', 'Utilities', 'Rent', 'Marketing', 'Maintenance', 'Other'];
// other_cash: cash that never was in a drawer, such as the owner's own.
const PAID_FROM = ['drawer', 'EasyPaisa', 'JazzCash', 'Bank', 'other_cash'];

// An expense is never edited or deleted. A mistake is cancelled with a reason
// and entered again. Only services/expenseService.js writes this.
const expenseSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    category: { type: String, required: true, enum: EXPENSE_CATEGORIES },
    date: { type: Date, default: Date.now }, // when it counts
    day: { type: String }, // the business day of `date`
    // Missing on expenses from before accounts were recorded.
    paidFrom: { type: String, enum: PAID_FROM },
    shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift' },
    supplier: { type: String, trim: true },
    supplierRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' }, // a payment to one of our suppliers
    reference: { type: String, trim: true }, // bill or transfer number
    description: { type: String, trim: true },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // One per attempt, so a double tap cannot record it twice.
    requestKey: { type: String, unique: true, sparse: true },

    voidedAt: { type: Date },
    // The day the cancellation counts: the same day while that is open, or the
    // day it was cancelled when the first one is closed.
    voidCountsAt: { type: Date },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidReason: { type: String }
}, {
    timestamps: true
});

expenseSchema.index({ date: -1 });
expenseSchema.index({ voidCountsAt: 1 });
expenseSchema.index({ supplierRecord: 1 }, { sparse: true });

module.exports = mongoose.model('Expense', expenseSchema);
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
module.exports.PAID_FROM = PAID_FROM;
