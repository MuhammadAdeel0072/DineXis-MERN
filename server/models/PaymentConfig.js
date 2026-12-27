const mongoose = require('mongoose');

// Empty means the restaurant does not accept that method.
const paymentConfigSchema = new mongoose.Schema({
    easypaisaNumber: { type: String, default: '' },
    jazzcashNumber: { type: String, default: '' },
    bankAccount: { type: String, default: '' },
    accountTitle: { type: String, default: '' },
    bankName: { type: String, default: '' }
}, {
    timestamps: true
});

module.exports = mongoose.model('PaymentConfig', paymentConfigSchema);
