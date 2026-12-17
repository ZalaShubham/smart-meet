const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { ROLES, PERMISSIONS, ROLE_PERMISSIONS, getEffectivePermissions } = require('../config/roles');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const getRoleMatrix = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    message: 'Role and permission matrix fetched',
    data: {
      roles: ROLES,
      permissions: PERMISSIONS,
      rolePermissions: ROLE_PERMISSIONS,
    },
  });
});

const getUsersSummary = asyncHandler(async (_req, res) => {
  const [totalUsers, activeUsers, roleAggregation, recentLogs] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ isActive: true }),
    User.aggregate([
      {
        $group: {
          _id: '$role',
          total: { $sum: 1 },
          active: {
            $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] },
          },
        },
      },
    ]),
    AuditLog.find()
      .sort({ createdAt: -1 })
      .limit(8)
      .populate('actorId', 'name email role')
      .lean(),
  ]);

  const byRole = {
    super_admin: { total: 0, active: 0 },
    meeting_admin: { total: 0, active: 0 },
    member: { total: 0, active: 0 },
  };

  roleAggregation.forEach((item) => {
    if (byRole[item._id]) {
      byRole[item._id] = { total: item.total, active: item.active };
    }
  });

  return sendSuccess(res, {
    message: 'User summary fetched',
    data: {
      totalUsers,
      activeUsers,
      inactiveUsers: totalUsers - activeUsers,
      byRole,
      recentAuditEvents: recentLogs,
    },
  });
});

const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, search, role, status } = req.query;

  const filter = {};
  if (role && role !== 'all') {
    filter.role = role;
  }
  if (status === 'active') {
    filter.isActive = true;
  } else if (status === 'inactive') {
    filter.isActive = false;
  }

  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: safeRegex }, { email: safeRegex }, { mobile: safeRegex }];
  }

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  const items = users.map((u) => ({
    ...u,
    id: u._id,
    permissions: getEffectivePermissions(u.role, u.customPermissions),
  }));

  return sendSuccess(res, {
    message: 'Users retrieved',
    data: { items },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const createUser = asyncHandler(async (req, res) => {
  const { name, email, mobile, password, role, organizationId, customPermissions, isActive } =
    req.body;

  const existing = await User.findOne({ $or: [{ email }, { mobile }] }).lean();
  if (existing) {
    const field = existing.email === email ? 'email' : 'mobile';
    throw new AppError(`A user with this ${field} already exists`, 409, 'DUPLICATE_USER', [
      { field, message: `Duplicate ${field}` },
    ]);
  }

  const user = await User.create({
    name,
    email,
    mobile,
    password,
    role,
    organizationId: organizationId || null,
    customPermissions,
    isActive,
    createdBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'USER_CREATED',
    entityType: 'User',
    entityId: user._id,
    after: { name: user.name, email: user.email, role: user.role, isActive: user.isActive },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'User account created successfully',
    data: {
      user: {
        ...user.toJSON(),
        id: user._id,
        permissions: getEffectivePermissions(user.role, user.customPermissions),
      },
    },
  });
});

const updateUserRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { role, customPermissions, reason } = req.body;

  const user = await User.findById(id);
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (user.role === ROLES.SUPER_ADMIN && role !== ROLES.SUPER_ADMIN) {
    const otherActiveSuperAdmins = await User.countDocuments({
      _id: { $ne: user._id },
      role: ROLES.SUPER_ADMIN,
      isActive: true,
    });
    if (otherActiveSuperAdmins === 0) {
      throw new AppError(
        'Cannot demote the only remaining active Super Admin',
        400,
        'LAST_SUPER_ADMIN'
      );
    }
  }

  const before = { role: user.role, customPermissions: user.customPermissions };
  user.role = role;
  if (Array.isArray(customPermissions)) {
    user.customPermissions = customPermissions;
  }
  await user.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'ROLE_UPDATED',
    entityType: 'User',
    entityId: user._id,
    reason,
    before,
    after: { role: user.role, customPermissions: user.customPermissions },
    req,
  });

  return sendSuccess(res, {
    message: 'User role updated successfully',
    data: {
      user: {
        ...user.toJSON(),
        id: user._id,
        permissions: getEffectivePermissions(user.role, user.customPermissions),
      },
    },
  });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { isActive, reason } = req.body;

  if (req.user._id.toString() === id && isActive === false) {
    throw new AppError('You cannot deactivate your own active account', 400, 'SELF_DEACTIVATION');
  }

  const user = await User.findById(id).select('+refreshTokens');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (user.role === ROLES.SUPER_ADMIN && !isActive) {
    const otherActiveSuperAdmins = await User.countDocuments({
      _id: { $ne: user._id },
      role: ROLES.SUPER_ADMIN,
      isActive: true,
    });
    if (otherActiveSuperAdmins === 0) {
      throw new AppError(
        'Cannot deactivate the only remaining active Super Admin',
        400,
        'LAST_SUPER_ADMIN'
      );
    }
  }

  const before = { isActive: user.isActive };
  user.isActive = isActive;
  if (!isActive) {
    user.refreshTokens = [];
  }
  await user.save();

  await recordAudit({
    actorId: req.user._id,
    action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    entityType: 'User',
    entityId: user._id,
    reason,
    before,
    after: { isActive: user.isActive },
    req,
  });

  return sendSuccess(res, {
    message: `User account ${isActive ? 'activated' : 'deactivated'} successfully`,
    data: {
      user: {
        ...user.toJSON(),
        id: user._id,
        permissions: getEffectivePermissions(user.role, user.customPermissions),
      },
    },
  });
});

module.exports = {
  getRoleMatrix,
  getUsersSummary,
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
};
