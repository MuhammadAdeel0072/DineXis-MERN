const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

const leaveRequestSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    from: { type: String, required: true }, // first day off
    to: { type: String, required: true }, // last day off
    reason: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'approved', 'refused', 'cancelled'], default: 'pending' },
    paid: { type: Boolean }, // decided with the approval
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedByName: { type: String },
    decidedAt: { type: Date },
    answer: { type: String }
}, {
    timestamps: true
});
leaveRequestSchema.index({ staff: 1, from: 1 });
leaveRequestSchema.index({ status: 1, from: 1 });
byBranch(leaveRequestSchema);

module.exports = mongoose.model('LeaveRequest', leaveRequestSchema);
