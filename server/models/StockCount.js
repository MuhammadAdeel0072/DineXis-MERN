const mongoose = require('mongoose');

// One count of the shelves: what should have been there, and what was.
const stockCountSchema = new mongoose.Schema({
    lines: [{
        _id: false,
        ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
        name: { type: String, required: true },
        unit: { type: String, required: true },
        expected: { type: Number, required: true },
        counted: { type: Number, required: true },
        difference: { type: Number, required: true },
        value: { type: Number, default: null } // of the difference; null: no price known
    }],
    note: { type: String },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    requestKey: { type: String, unique: true, sparse: true }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

module.exports = mongoose.model('StockCount', stockCountSchema);
