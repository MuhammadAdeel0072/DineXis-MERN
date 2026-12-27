const mongoose = require('mongoose');

// One record with the figures only the restaurant can decide. The defaults
// repeat how the app behaved before these were configurable; they are not
// recommendations.
const businessSettingsSchema = new mongoose.Schema({
    _id: { type: String, default: 'business' },
    deliveryFee: { type: Number, default: 5, min: 0 },
    freeDeliveryAbove: { type: Number, default: 50, min: 0 }, // 0 = never free
    taxRatePercent: { type: Number, default: 0, min: 0, max: 100 }, // until the first TaxRate begins
    pickupEnabled: { type: Boolean, default: true },
    // Sales after midnight count for the previous day until this hour.
    businessDayStartHour: { type: Number, default: 0, min: 0, max: 12 },
    timezone: { type: String, default: 'Asia/Karachi' },
    // Shown on receipts. Empty ones are left out.
    businessName: { type: String, default: '' },
    businessAddress: { type: String, default: '' },
    businessPhone: { type: String, default: '' },
    taxName: { type: String, default: '' }, // what the tax is called on the bill
    taxNumber: { type: String, default: '' }, // the registration number
    receiptNote: { type: String, default: '' },
    reservationMinutes: { type: Number, default: 120, min: 15, max: 720 }, // how long a booking keeps a table
    reservationAdvance: { type: Number, default: 1000, min: 0 },
    // Figures an admin has saved. The others are still our placeholders.
    confirmed: { type: [String], default: [] }
}, {
    timestamps: true
});

module.exports = mongoose.model('BusinessSettings', businessSettingsSchema);
