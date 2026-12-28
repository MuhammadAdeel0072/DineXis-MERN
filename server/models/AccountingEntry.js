const mongoose = require('mongoose');

// The summary of one closed day in the accounting program. Only
// services/accountingService.js writes this.
const accountingEntrySchema = new mongoose.Schema({
    day: { type: String, required: true },
    connection: { type: mongoose.Schema.Types.ObjectId, ref: 'IntegrationConnection', required: true },
    environment: { type: String, enum: ['sandbox', 'production'], required: true },
    // Bills of suppliers are not part of the closing, so they are kept here.
    extras: { bought: { type: Number, default: 0 }, paidToSuppliers: { type: Number, default: 0 } },
    state: { type: String, enum: ['waiting', 'sent', 'failed', 'unknown', 'dropped'], default: 'waiting' },
    problem: { type: String },
    text: { type: String }, // how we find it again
    lines: [{ _id: false, account: String, amount: Number, text: String }],
    externalId: { type: String },
    externalStatus: { type: String },
    sentAt: { type: Date },
    // The last comparison with what the program shows now.
    match: { type: new mongoose.Schema({ state: { type: String, enum: ['same', 'different', 'gone'] }, differences: [{ _id: false, account: String, here: Number, there: Number }], at: Date }, { _id: false }) }
}, {
    timestamps: true
});

accountingEntrySchema.index({ connection: 1, day: 1 }, { unique: true });

module.exports = mongoose.model('AccountingEntry', accountingEntrySchema);
