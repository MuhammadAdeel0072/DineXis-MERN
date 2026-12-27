const mongoose = require('mongoose');

// One person's pay for one month. A draft holds only what the owner added; the
// rest is worked out from the records until the slip is approved, which
// freezes everything. What was paid out is found from the expenses.
const paySlipSchema = new mongoose.Schema({
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    month: { type: String, required: true }, // "2026-12"
    status: { type: String, enum: ['draft', 'approved'], default: 'draft' },
    lines: [{
        _id: false,
        kind: { type: String, enum: ['add', 'deduct'], required: true },
        label: { type: String, required: true },
        amount: { type: Number, required: true }
    }],
    advanceTaken: { type: Number, default: 0 }, // held back for advances paid earlier
    frozen: {
        name: String, role: String, type: { type: String }, rate: Number,
        days: Number, minutes: Number, absences: Number, paidLeave: Number, unpaidLeave: Number,
        base: Number, net: Number
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date }
}, {
    timestamps: true
});
paySlipSchema.index({ staff: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('PaySlip', paySlipSchema);
