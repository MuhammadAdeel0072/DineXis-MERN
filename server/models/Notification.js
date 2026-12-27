const mongoose = require('mongoose');

// What we tell a customer. Written in the same transaction as the change it is
// about, so nobody hears of something that did not happen. Sent afterwards.
const notificationSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    kind: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    readAt: { type: Date },
    told: { type: Boolean, default: false }, // shown live in an open app
    // none: not an email. waiting -> sending -> sent, or waiting again, or failed.
    email: { type: String, enum: ['none', 'waiting', 'sending', 'sent', 'failed'], default: 'none' },
    tries: { type: Number, default: 0 },
    nextTryAt: { type: Date }
}, {
    timestamps: true
});

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ email: 1, nextTryAt: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
