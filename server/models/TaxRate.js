const mongoose = require('mongoose');

const percent = { type: Number, required: true, min: 0, max: 100 };

// The tax the owner entered, for each way to pay, from a business day on.
// The newest entry that has begun counts. Entries are never edited.
const taxRateSchema = new mongoose.Schema({
    from: { type: String, required: true }, // YYYY-MM-DD
    rates: { cash: percent, EasyPaisa: percent, JazzCash: percent, Bank: percent, Online: { ...percent, required: false } },
    note: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

taxRateSchema.index({ from: -1, _id: -1 });

module.exports = mongoose.model('TaxRate', taxRateSchema);
