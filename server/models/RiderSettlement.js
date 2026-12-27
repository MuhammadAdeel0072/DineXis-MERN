const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// A rider hands in the cash of finished deliveries. It goes into the open
// drawer of the person receiving it. Payments point here once handed in.
const riderSettlementSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift', required: true },
    payments: { type: Number, required: true }, // how many orders it covers
    expectedCash: { type: Number, required: true },
    receivedCash: { type: Number, required: true, min: 0 },
    difference: { type: Number, required: true }, // received less expected
    reason: { type: String },
    // review: a difference that nobody has approved yet.
    status: { type: String, enum: ['review', 'done'], required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    approvalNote: { type: String }
}, {
    timestamps: true
});

riderSettlementSchema.index({ createdAt: -1 });
riderSettlementSchema.index({ rider: 1, createdAt: -1 });
riderSettlementSchema.index({ shift: 1 });

byBranch(riderSettlementSchema);

module.exports = mongoose.model('RiderSettlement', riderSettlementSchema);
