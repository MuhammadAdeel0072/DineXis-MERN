const mongoose = require('mongoose');

// Every change to a dish's count, never edited afterwards. The changes of a
// dish always add up to its current countInStock.
const stockMovementSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true }, // kept if the dish is deleted
    type: {
        type: String,
        required: true,
        // adjustment: someone counted what is there and corrected the number
        enum: ['opening', 'sale', 'return', 'waste', 'received', 'adjustment']
    },
    quantity: { type: Number, required: true, min: 0 }, // how much was involved
    change: { type: Number, required: true }, // effect on the count, may be 0
    balanceAfter: { type: Number, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    batch: { type: String }, // which round or removal of the order
    reason: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

stockMovementSchema.index({ product: 1, _id: -1 });
// Each round of an order can take, return or waste each dish only once.
stockMovementSchema.index(
    { order: 1, product: 1, type: 1, batch: 1 },
    { unique: true, partialFilterExpression: { order: { $exists: true } } }
);

module.exports = mongoose.model('StockMovement', stockMovementSchema);
