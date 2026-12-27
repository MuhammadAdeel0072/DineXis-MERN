const mongoose = require('mongoose');

// What one portion takes. A dish without sizes has one part with neither size
// nor option; a dish with sizes has a part for each; a choice such as extra
// cheese has a part of its own, added on top.
const recipeSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, unique: true },
    parts: [{
        _id: false,
        size: { type: String },
        group: { type: String },
        option: { type: String },
        lines: [{
            _id: false,
            ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient', required: true },
            quantity: { type: Number, required: true, min: 0 }
        }]
    }]
}, {
    timestamps: true
});

recipeSchema.index({ 'parts.lines.ingredient': 1 });

module.exports = mongoose.model('Recipe', recipeSchema);
