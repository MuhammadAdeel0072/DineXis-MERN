const AuditLog = require('../models/AuditLog');

/**
 * Record an action. Call it inside the transaction that makes the change, so
 * there is never a change without its entry, or an entry without its change.
 * Never put passwords, codes or full card details in `details`.
 */
const recordAudit = (actor, action, summary, { entity, entityId, details } = {}) => AuditLog.create({
  actor: actor?._id,
  actorName: actor ? `${actor.firstName || ''} ${actor.lastName || ''}`.trim() || actor.email : 'System',
  actorRole: actor?.role || 'system',
  action,
  summary,
  entity,
  entityId: entityId ? String(entityId) : undefined,
  details,
});

module.exports = { recordAudit };
