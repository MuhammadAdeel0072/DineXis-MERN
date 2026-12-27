const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// Areas with one delivery fee. There are no defaults for the figures: the
// owner enters them. Until the first zone exists, the single fee in the
// business settings applies everywhere.
const deliveryZoneSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    name: { type: String, required: true },
    key: { type: String, required: true, unique: true }, // the name in lower case
    areas: { type: [String], required: true },
    areaKeys: { type: [String], required: true, unique: true }, // an area is in one zone only
    fee: { type: Number, required: true, min: 0 },
    freeAbove: { type: Number, min: 0 }, // missing: never free
    minOrder: { type: Number, required: true, min: 0 }, // food only; 0 = no minimum
    isActive: { type: Boolean, default: true },
    days: { type: [Number], default: [] }, // 0 = Sunday; none = every day
    from: { type: String, default: '' }, // "18:00"; empty = all day
    to: { type: String, default: '' }
}, {
    timestamps: true
});

byBranch(deliveryZoneSchema);

module.exports = mongoose.model('DeliveryZone', deliveryZoneSchema);
