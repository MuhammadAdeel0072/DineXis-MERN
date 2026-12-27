const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

// Who did what to money, access and settings. Entries are only ever added.
const auditLogSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String },
    actorRole: { type: String },
    action: { type: String, required: true }, // e.g. "payment.verified"
    summary: { type: String, required: true }, // a sentence for people
    entity: { type: String },
    entityId: { type: String },
    details: { type: mongoose.Schema.Types.Mixed }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ entityId: 1, createdAt: -1 });

const refuse = async () => { throw new Error('Audit entries cannot be changed'); };
auditLogSchema.pre(/^(update|findOneAnd|replace|delete)/, refuse);
auditLogSchema.pre('save', async function () { if (!this.isNew) await refuse(); });

byBranch(auditLogSchema);

module.exports = mongoose.model('AuditLog', auditLogSchema);
