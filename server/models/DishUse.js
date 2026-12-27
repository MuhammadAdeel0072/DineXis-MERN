const mongoose = require('mongoose');

// What one portion on an order took, as the recipe was then. Kept apart from
// Order, which customers can read. Moving or splitting a bill keeps the link.
const dishUseSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    lines: [{
        _id: false,
        ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
        quantity: { type: Number, required: true }
    }],
    // The ingredients of the dish without its choices; null: not all have a price.
    foodCost: { type: Number, default: null }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

module.exports = mongoose.model('DishUse', dishUseSchema);
