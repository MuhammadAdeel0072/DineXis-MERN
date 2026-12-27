const mongoose = require('mongoose');

const WASTE_CAUSES = ['Spoiled', 'Expired', 'Dropped or spilled', 'Cooked wrong', 'Other'];

// Every change to an ingredient, never edited afterwards. The changes always
// add up to its present quantity.
const ingredientMovementSchema = new mongoose.Schema({
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
    name: { type: String, required: true },
    unit: { type: String, required: true },
    type: {
        type: String,
        required: true,
        // used, returned: by an order. count: someone counted and corrected it.
        // undone: a delivery that was entered wrongly.
        enum: ['opening', 'received', 'undone', 'used', 'returned', 'waste', 'count']
    },
    quantity: { type: Number, required: true, min: 0 }, // how much was involved
    change: { type: Number, required: true }, // 0 for cooked food: it was used already
    balanceAfter: { type: Number, required: true },
    value: { type: Number, default: null }, // of `quantity` in rupees then; null: not known
    cause: { type: String }, // of waste
    reason: { type: String },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    batch: { type: String }, // which round or removal of the order
    purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase' },
    count: { type: mongoose.Schema.Types.ObjectId, ref: 'StockCount' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    requestKey: { type: String, unique: true, sparse: true } // a repeated tap
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

ingredientMovementSchema.index({ ingredient: 1, _id: -1 });
ingredientMovementSchema.index({ createdAt: 1 });
ingredientMovementSchema.index(
    { order: 1, ingredient: 1, type: 1, batch: 1 },
    { unique: true, partialFilterExpression: { order: { $exists: true } } }
);

module.exports = mongoose.model('IngredientMovement', ingredientMovementSchema);
module.exports.WASTE_CAUSES = WASTE_CAUSES;
