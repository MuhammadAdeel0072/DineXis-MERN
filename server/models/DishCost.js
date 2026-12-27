const mongoose = require('mongoose');

// What the owner says a dish costs to make, from a moment on. Kept apart from
// Product, which customers can read. Each change is a new entry, so dishes
// already sold keep the cost they had.
const dishCostSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantName: { type: String },
    cost: { type: Number, min: 0, default: null }, // null: not known any more
    from: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
});

dishCostSchema.index({ product: 1, from: 1 });

module.exports = mongoose.model('DishCost', dishCostSchema);
