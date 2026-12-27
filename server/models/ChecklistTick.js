const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// One thing done on one day at one branch, and by whom.
const checklistTickSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    checklist: { type: mongoose.Schema.Types.ObjectId, ref: 'Checklist', required: true },
    item: { type: mongoose.Schema.Types.ObjectId, required: true },
    text: { type: String, required: true }, // as it was that day
    day: { type: String, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    byName: { type: String }
}, {
    timestamps: true
});
checklistTickSchema.index({ day: 1, branch: 1, checklist: 1, item: 1 }, { unique: true });
byBranch(checklistTickSchema);

module.exports = mongoose.model('ChecklistTick', checklistTickSchema);
