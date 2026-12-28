const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// A bill, or the return of one, for the tax office. `number` is what the tax
// office answered; it is never made up here. Only services/fiscalService.js
// writes this.
const fiscalInvoiceSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    connection: { type: mongoose.Schema.Types.ObjectId, ref: 'IntegrationConnection', required: true },
    environment: { type: String, enum: ['sandbox', 'production'], required: true },
    kind: { type: String, enum: ['sale', 'credit'], required: true },
    ourNumber: { type: String, required: true }, // the receipt number; returns add -C1, -C2
    refersTo: { type: mongoose.Schema.Types.ObjectId, ref: 'FiscalInvoice' },
    refund: { type: Number }, // credit: the rupees given back, tax included
    // held: something must be decided or filled in first. unknown: sent, but no
    // answer came.
    state: { type: String, enum: ['waiting', 'sent', 'held', 'failed', 'unknown', 'dropped'], default: 'waiting' },
    problem: { type: String },
    triedAt: { type: Date },
    sentAt: { type: Date },
    number: { type: String },
    answerCode: { type: String },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // a person looked the number up
    payload: { type: mongoose.Schema.Types.Mixed } // exactly what was sent
}, {
    timestamps: true
});

fiscalInvoiceSchema.index({ connection: 1, ourNumber: 1 }, { unique: true });
fiscalInvoiceSchema.index({ order: 1, kind: 1 });
fiscalInvoiceSchema.index({ state: 1, createdAt: -1 });
byBranch(fiscalInvoiceSchema);

module.exports = mongoose.model('FiscalInvoice', fiscalInvoiceSchema);
