const mongoose = require('mongoose');

// One comparison of a wallet or bank statement with what was recorded for that
// day. A new comparison replaces the last one; none is ever deleted.
const accountMatchSchema = new mongoose.Schema({
    day: { type: String, required: true },
    account: { type: String, enum: ['EasyPaisa', 'JazzCash', 'Bank'], required: true },
    moneyIn: { type: Number, required: true }, // on the statement
    moneyOut: { type: Number, required: true },
    expectedIn: { type: Number, required: true }, // recorded here
    expectedOut: { type: Number, required: true },
    difference: { type: Number, required: true }, // statement less recorded
    // review: in or out differs and nobody else has approved it yet.
    status: { type: String, enum: ['review', 'done', 'replaced'], required: true },
    reason: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    approvalNote: { type: String }
}, {
    timestamps: true
});

accountMatchSchema.index({ day: 1, account: 1, status: 1 });

module.exports = mongoose.model('AccountMatch', accountMatchSchema);
