const mongoose = require('mongoose');

// A message from a provider whose signature was right. Providers send the same
// one several times; it is kept, and acted on, once. Only what we need of it is
// kept: no names, emails or card details.
const webhookEventSchema = new mongoose.Schema({
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    connection: { type: mongoose.Schema.Types.ObjectId, ref: 'IntegrationConnection', required: true },
    environment: { type: String, required: true },
    type: { type: String, required: true },
    subject: { type: String }, // what it is about, e.g. the payment at the provider
    status: { type: String, enum: ['received', 'done', 'ignored'], default: 'received' },
    note: { type: String },
    deliveries: { type: Number, default: 1 },
    handledAt: { type: Date }
}, {
    timestamps: true
});

webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
webhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 400 * 24 * 3600 });

module.exports = mongoose.model('WebhookEvent', webhookEventSchema);
