const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// One stretch of work, from clocking in to clocking out. A correction keeps
// what was there before; an entry is never deleted, only taken out.
const attendanceSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    day: { type: String, required: true }, // the business day it began
    inAt: { type: Date, required: true },
    outAt: { type: Date },
    open: { type: Boolean }, // true until they clock out
    source: { type: String, enum: ['clock', 'manager'], required: true },
    changes: [{
        _id: false,
        at: Date,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        byName: String,
        reason: String,
        inAt: Date, // before the change
        outAt: Date
    }],
    removedAt: { type: Date }
}, {
    timestamps: true
});
attendanceSchema.index({ staff: 1 }, { unique: true, partialFilterExpression: { open: true } });
attendanceSchema.index({ staff: 1, day: 1 });
attendanceSchema.index({ day: 1 });
byBranch(attendanceSchema);

module.exports = mongoose.model('Attendance', attendanceSchema);
