const mongoose = require('mongoose');

// A place we sell from. The first one is the main branch: records without a
// branch belong to it, so a restaurant with one place needs no set-up.
const branchSchema = new mongoose.Schema({
    name: { type: String, required: true },
    key: { type: String, required: true, unique: true }, // the name in lower case
    isMain: { type: Boolean },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    // Online orders are stopped for now, for example when the kitchen is full.
    pausedAt: { type: Date },
    pauseReason: { type: String }, // customers read this
    changes: { type: Number, default: 0 }
}, {
    timestamps: true
});
branchSchema.index({ isMain: 1 }, { unique: true, partialFilterExpression: { isMain: true } });

module.exports = mongoose.model('Branch', branchSchema);
