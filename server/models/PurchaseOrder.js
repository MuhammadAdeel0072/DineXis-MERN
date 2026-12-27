const mongoose = require('mongoose');

// Asked from a supplier. It changes no stock: a Purchase does, on arrival.
const purchaseOrderSchema = new mongoose.Schema({
    number: { type: String, required: true, unique: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
    status: { type: String, enum: ['ordered', 'part_received', 'received', 'cancelled'], default: 'ordered' },
    lines: [{
        _id: false,
        ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
        name: { type: String, required: true },
        unit: { type: String, required: true },
        quantity: { type: Number, required: true },
        received: { type: Number, default: 0 }
    }],
    note: { type: String },
    endReason: { type: String }, // why it was cancelled, or the rest never came
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    requestKey: { type: String, unique: true, sparse: true }
}, {
    timestamps: true
});

purchaseOrderSchema.index({ status: 1, _id: -1 });

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);
