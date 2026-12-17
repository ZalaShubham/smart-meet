const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const listAuditLogs = asyncHandler(async (req, res) => {
  const { page = 1, limit = 30, action = 'all', entityType = 'all' } = req.query;
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.min(100, Math.max(1, Number(limit)));

  const filter = {};
  if (action && action !== 'all') filter.action = action;
  if (entityType && entityType !== 'all') filter.entityType = entityType;

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Audit logs retrieved',
    data: { items: items.map((l) => ({ ...l, id: l._id })) },
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

module.exports = { listAuditLogs };
