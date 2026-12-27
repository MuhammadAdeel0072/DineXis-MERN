const mongoose = require('mongoose');

// Dishes that are served at certain hours, such as breakfast. A dish on no
// menu is always served.
const menuSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, unique: true }, // the name without capitals
    products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    days: { type: [Number], default: [] }, // 0 is Sunday; none means every day
    from: { type: String, default: '' }, // "07:00"; empty means all day
    to: { type: String, default: '' }, // earlier than `from`: after midnight
    isActive: { type: Boolean, default: true }
}, {
    timestamps: true
});

menuSchema.index({ products: 1 });

module.exports = mongoose.model('Menu', menuSchema);
