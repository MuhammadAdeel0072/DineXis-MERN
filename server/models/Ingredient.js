const mongoose = require('mongoose');

// What the kitchen cooks with. Amounts are in the smallest unit: grams,
// millilitres or pieces. Only services/ingredientService.js changes `quantity`
// and `cost`, and leaves an IngredientMovement each time.
const ingredientSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, unique: true }, // the name, so none is entered twice
    unit: { type: String, required: true, enum: ['g', 'ml', 'piece'] },
    quantity: { type: Number, default: 0 }, // below zero: more was used than recorded
    // The average price of one gram, millilitre or piece. null: nobody said.
    cost: { type: Number, default: null, min: 0 },
    lowAt: { type: Number, default: null, min: 0 }, // warn at this amount; null: never
    lowSince: { type: Date },
    lowTold: { type: Boolean }, // staff were told about the present shortage
    inUse: { type: Boolean, default: true },
    changes: { type: Number, default: 0 } // written first by every change, so none is lost
}, {
    timestamps: true
});

module.exports = mongoose.model('Ingredient', ingredientSchema);
