const AuditLog = require('../models/AuditLog');

async function recordAudit({
  actorId = null,
  action,
  entityType,
  entityId = null,
  reason = '',
  before = null,
  after = null,
  req = null,
}) {
  try {
    await AuditLog.create({
      actorId,
      action,
      entityType,
      entityId,
      reason,
      before,
      after,
      ipAddress: req ? req.ip || '' : '',
      userAgent: req ? (req.get('user-agent') || '').slice(0, 250) : '',
    });
  } catch (err) {
    // Audit write failures should not crash auth flows, but should be surfaced to stderr without secrets
    console.error(`[AuditLog] Failed to record ${action}:`, err.message);
  }
}

module.exports = { recordAudit };
