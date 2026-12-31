const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
    name: { type: String, required: true },
    code: { type: String, unique: true, sparse: true }, // typed at the counter, such as "P1"
    pctCode: { type: String }, // PRA's code, only when it differs from the restaurant's usual one
    image: { type: String, required: true },
    description: { type: String, required: true },
    category: {
        type: String,
        required: true
    },
    price: { type: Number, default: 0 },
    // Off: never runs out by itself. On: orders take from countInStock.
    trackStock: { type: Boolean, default: false },
    countInStock: { type: Number, required: true, default: 0 },
    lowStockThreshold: { type: Number, default: 10 },
    isAvailable: { type: Boolean, default: true },
    isSpecial: { type: Boolean, default: false },
    spicyLevel: { type: Number, default: 0 },
    isVegetarian: { type: Boolean, default: false },
    isBestSeller: { type: Boolean, default: false },
    preparationTime: { type: Number, min: 0, max: 600 }, // minutes; none until the restaurant enters it
    dietaryInfo: [String],
    hasVariants: { type: Boolean, default: false },
    variants: [
        {
            name: { type: String, required: true },
            price: { type: Number, required: true },
            prepTime: { type: Number, default: 0 }
        }
    ],
    // What can be chosen with it, such as a crust or toppings. Prices are added
    // to the price of the dish or size.
    variationGroups: {
        type: [new mongoose.Schema({
            name: { type: String, required: true },
            type: { type: String, enum: ['single', 'multiple'], default: 'single' },
            required: { type: Boolean, default: false },
            options: [new mongoose.Schema({
                name: { type: String, required: true },
                price: { type: Number, required: true, min: 0 },
                isAvailable: { type: Boolean, default: true }
            }, { _id: false })]
        }, { _id: false })],
        default: []
    },
    tags: {
        type: [String],
        default: []
    },
}, {
    timestamps: true
});

// Pre-save validation for variants
productSchema.pre('save', async function() {
    if (this.hasVariants && this.variants && this.variants.length > 0) {
        const variantNames = this.variants.map(v => v.name.toLowerCase().trim());
        const uniqueNames = new Set(variantNames);
        if (uniqueNames.size !== variantNames.length) {
            throw new Error('Duplicate variant names found');
        }

        for (const variant of this.variants) {
            if (!variant.name || variant.name.trim() === '') {
                throw new Error('Each variant must have a name');
            }
            if (variant.price === undefined || variant.price === null || variant.price < 0) {
                throw new Error(`Variant '${variant.name}' must have a valid price`);
            }
        }
    } else if (this.hasVariants && (!this.variants || this.variants.length === 0)) {
        throw new Error('Products with variations enabled must have at least one variant');
    }
});

// Index for category filtering
productSchema.index({ category: 1 });

module.exports = mongoose.model('Product', productSchema);
