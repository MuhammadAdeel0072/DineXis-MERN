const mongoose = require('mongoose');

// What is owed is never stored: it is owedBefore, plus deliveries, less the
// expenses that paid for them. See services/supplierService.js.
const supplierSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, unique: true },
    phone: { type: String, trim: true },
    note: { type: String, trim: true },
    owedBefore: { type: Number, default: 0 }, // from before DineXis was used
    inUse: { type: Boolean, default: true }
}, {
    timestamps: true
});

module.exports = mongoose.model('Supplier', supplierSchema);
