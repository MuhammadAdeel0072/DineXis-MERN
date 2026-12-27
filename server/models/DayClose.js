const mongoose = require('mongoose');

// A business day that was counted and locked. It is written once: later
// corrections are new payments, refunds or expenses on the next open day.
const dayCloseSchema = new mongoose.Schema({
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD
    // The day's exact limits. Money from `end` on belongs to the next day.
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    closedAt: { type: Date, required: true },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    closedByName: { type: String },
    figures: { type: mongoose.Schema.Types.Mixed, required: true }, // see financeService.dayFigures
    leftOpen: { type: [mongoose.Schema.Types.Mixed], default: [] }, // what was not finished, and why
    note: { type: String }
}, {
    minimize: false
});

dayCloseSchema.index({ start: 1 });

const refuse = async () => { throw new Error('A closed day cannot be changed'); };
dayCloseSchema.pre(/^(update|findOneAnd|replace|delete)/, refuse);
dayCloseSchema.pre('save', async function () { if (!this.isNew) await refuse(); });

module.exports = mongoose.model('DayClose', dayCloseSchema);
