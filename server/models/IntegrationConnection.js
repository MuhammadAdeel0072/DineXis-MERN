const mongoose = require('mongoose');

// One account at an outside service. Only services/integrations/connections.js
// writes this. Credentials are locked (see secretBox.js) and never leave the
// server; what people see is `hint`.
const connectionSchema = new mongoose.Schema({
    provider: { type: String, required: true },
    kind: { type: String, required: true, enum: ['payment', 'fiscal', 'accounting', 'ai'] },
    environment: { type: String, required: true, enum: ['sandbox', 'production'] },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null }, // null: the main branch, or the whole restaurant
    enabled: { type: Boolean, default: false },
    settings: { type: mongoose.Schema.Types.Mixed, default: {} },
    secrets: { type: Map, of: new mongoose.Schema({ box: String, hint: String, at: Date }, { _id: false }), default: {} },
    // What the last real answer of the provider said.
    health: {
        state: { type: String, enum: ['untested', 'ok', 'problem'], default: 'untested' },
        message: { type: String },
        at: { type: Date }
    },
    webhooks: { lastAt: { type: Date }, refused: { type: Number, default: 0 }, lastRefusedAt: { type: Date } },
    signIn: { type: { state: String, until: Date, by: mongoose.Schema.Types.ObjectId }, default: undefined }, // a sign-in under way
    renewing: { type: Date }, // one process renews an access token at a time
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true,
    minimize: false
});

connectionSchema.index({ provider: 1, environment: 1, branch: 1 }, { unique: true });
// The sandbox and the real account can never both be in use.
connectionSchema.index({ kind: 1, branch: 1 }, { unique: true, partialFilterExpression: { enabled: true } });

module.exports = mongoose.model('IntegrationConnection', connectionSchema);
