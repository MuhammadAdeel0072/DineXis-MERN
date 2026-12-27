const mongoose = require('mongoose');

// Goods that arrived, by the weight and price on the bill. Never edited: a
// wrong one is cancelled with a reason and entered again.
const purchaseSchema = new mongoose.Schema({
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder' },
    billNumber: { type: String, trim: true },
    lines: [{
        _id: false,
        ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
        name: { type: String, required: true },
        unit: { type: String, required: true },
        quantity: { type: Number, required: true },
        total: { type: Number, required: true } // rupees for the whole line
    }],
    total: { type: Number, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    requestKey: { type: String, unique: true, sparse: true },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelReason: { type: String }
}, {
    timestamps: true
});

purchaseSchema.index({ supplier: 1, _id: -1 });
purchaseSchema.index({ 'lines.ingredient': 1, _id: -1 });

module.exports = mongoose.model('Purchase', purchaseSchema);
