const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// One planned shift of one person. Staff see it once it is published.
const rosterShiftSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    day: { type: String, required: true }, // the business day it belongs to
    from: { type: String, required: true }, // "18:00"
    to: { type: String, required: true }, // earlier than `from`: after midnight
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    note: { type: String, default: '' },
    publishedAt: { type: Date }
}, {
    timestamps: true
});
rosterShiftSchema.index({ staff: 1, day: 1 });
rosterShiftSchema.index({ day: 1 });
byBranch(rosterShiftSchema);

module.exports = mongoose.model('RosterShift', rosterShiftSchema);
