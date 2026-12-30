const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// Something to do at an outside service. It is saved together with the change
// that needs it and carried out afterwards by the worker, so a provider that is
// down never holds up a sale. Only services/integrations/jobs.js writes this.
const jobSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
    type: { type: String, required: true }, // e.g. "fiscal.send"
    key: { type: String, required: true, unique: true }, // the same work is never planned twice
    title: { type: String, required: true }, // for people
    connection: { type: mongoose.Schema.Types.ObjectId, ref: 'IntegrationConnection' },
    provider: { type: String },
    environment: { type: String, enum: ['sandbox', 'production'] },
    entityId: { type: String },
    // unknown: it was sent, but no answer came. Without `nextAt` a person decides.
    status: { type: String, enum: ['waiting', 'sending', 'done', 'failed', 'unknown', 'dropped'], default: 'waiting' },
    attempts: { type: Number, default: 0 },
    nextAt: { type: Date },
    lease: { type: String },
    leaseUntil: { type: Date },
    error: { type: String },
    result: { type: String },
    finishedAt: { type: Date },
    history: [{ _id: false, at: Date, outcome: String, message: String, ms: Number, by: String }]
}, {
    timestamps: true
});

jobSchema.index({ status: 1, nextAt: 1 });
jobSchema.index({ connection: 1, createdAt: -1 });
jobSchema.index({ type: 1, entityId: 1 });
jobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: 180 * 24 * 3600, partialFilterExpression: { status: 'done' } });
byBranch(jobSchema);

module.exports = mongoose.model('IntegrationJob', jobSchema);
