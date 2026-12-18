const User = require('../models/User');
const Organization = require('../models/Organization');
const Member = require('../models/Member');
const AuditLog = require('../models/AuditLog');
const env = require('../config/env');
const { ROLES, getEffectivePermissions } = require('../config/roles');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { generateSecureToken, hashToken } = require('../utils/crypto');
const { generateUniqueMemberId } = require('../utils/memberIdGenerator');
const {
  REFRESH_COOKIE_NAME,
  signAccessToken,
  getRefreshCookieOptions,
  createRefreshSession,
  pruneExpiredSessions,
} = require('../services/tokenService');
const { recordAudit } = require('../services/auditService');
const { sendPasswordResetEmail } = require('../services/emailService');

function formatAuthUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    organizationId: user.organizationId,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    permissions: getEffectivePermissions(user.role, user.customPermissions),
  };
}

function attachRefreshSession(res, user, req) {
  const { rawToken, sessionRecord } = createRefreshSession({
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });

  const activeSessions = pruneExpiredSessions(user.refreshTokens);
  // Cap concurrent refresh sessions per user at 10
  if (activeSessions.length >= 10) {
    activeSessions.shift();
  }
  activeSessions.push(sessionRecord);
  user.refreshTokens = activeSessions;

  res.cookie(REFRESH_COOKIE_NAME, rawToken, getRefreshCookieOptions());
}

const getBootstrapStatus = asyncHandler(async (_req, res) => {
  const userCount = await User.countDocuments();
  return sendSuccess(res, {
    message: 'Bootstrap status retrieved',
    data: {
      needsBootstrap: userCount === 0,
    },
  });
});

const bootstrapSuperAdmin = asyncHandler(async (req, res) => {
  const existingCount = await User.countDocuments();
  if (existingCount > 0) {
    throw new AppError(
      'Initial Super Admin bootstrap is disabled because users already exist.',
      403,
      'BOOTSTRAP_DISABLED'
    );
  }

  const { name, email, mobile, password } = req.body;
  const user = new User({
    name,
    email,
    mobile,
    password,
    role: ROLES.SUPER_ADMIN,
    isActive: true,
    lastLoginAt: new Date(),
  });

  attachRefreshSession(res, user, req);
  await user.save();

  const accessToken = signAccessToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'BOOTSTRAP_SUPER_ADMIN',
    entityType: 'User',
    entityId: user._id,
    after: { email: user.email, role: user.role },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Initial Super Admin created successfully',
    data: {
      accessToken,
      user: formatAuthUser(user),
    },
  });
});

async function linkOrCreateMemberForOrg(user, organizationId) {
  if (!organizationId) return null;
  const org = await Organization.findOne({ _id: organizationId, isActive: true }).lean();
  if (!org) {
    throw new AppError('Selected organization not found or inactive', 404, 'ORG_NOT_FOUND');
  }

  let member = await Member.findOne({
    organizationId,
    $or: [{ userId: user._id }, { mobile: user.mobile }, { email: user.email }],
  });

  if (member) {
    if (!member.userId) {
      member.userId = user._id;
    }
    member.status = 'active';
    await member.save();
  } else {
    const generatedId = await generateUniqueMemberId(user.name, user.mobile, organizationId);
    member = await Member.create({
      memberId: generatedId,
      fullName: user.name,
      email: user.email,
      mobile: user.mobile,
      organizationId,
      userId: user._id,
      status: 'active',
    });
  }

  // Deactivate previous active member links for this user in other organizations (preserving history)
  await Member.updateMany(
    { userId: user._id, organizationId: { $ne: organizationId }, status: 'active' },
    { $set: { status: 'inactive' } }
  );

  return member;
}

const register = asyncHandler(async (req, res) => {
  const { name, email, mobile, password, organizationId } = req.body;

  const existing = await User.findOne({
    $or: [{ email }, { mobile }],
  }).lean();

  if (existing) {
    const field = existing.email === email ? 'email' : 'mobile';
    throw new AppError(`An account with this ${field} already exists`, 409, 'DUPLICATE_USER', [
      { field, message: `This ${field} is already registered` },
    ]);
  }

  if (organizationId) {
    const orgExists = await Organization.findOne({ _id: organizationId, isActive: true }).lean();
    if (!orgExists) {
      throw new AppError('Selected organization not found or inactive', 404, 'ORG_NOT_FOUND');
    }
  }

  const user = new User({
    name,
    email,
    mobile,
    password,
    role: ROLES.MEMBER,
    organizationId: organizationId || null,
    isActive: true,
    lastLoginAt: new Date(),
  });

  attachRefreshSession(res, user, req);
  await user.save();

  if (organizationId) {
    await linkOrCreateMemberForOrg(user, organizationId);
  }

  const accessToken = signAccessToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: user._id,
    after: { email: user.email, role: user.role },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Registration successful',
    data: {
      accessToken,
      user: formatAuthUser(user),
    },
  });
});

async function generateUniqueOrgCode(orgName, requestedCode) {
  if (requestedCode && requestedCode.trim()) {
    const normalized = requestedCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const exists = await Organization.findOne({ code: normalized }).lean();
    if (exists) {
      throw new AppError('Organization code is already taken', 409, 'ORG_CODE_EXISTS');
    }
    return normalized;
  }

  const prefix = (orgName || 'ORG')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'X');

  for (let i = 0; i < 8; i += 1) {
    const suffix = Math.floor(10 + Math.random() * 89);
    const candidate = `${prefix}-${suffix}`;
    const exists = await Organization.findOne({ code: candidate }).lean();
    if (!exists) return candidate;
  }
  return `${prefix}-${Date.now().toString().slice(-4)}`;
}

const registerOrganization = asyncHandler(async (req, res) => {
  const {
    organizationName,
    organizationCode,
    organizationType = 'organization',
    name,
    email,
    mobile,
    password,
  } = req.body;

  const existingUser = await User.findOne({
    $or: [{ email: email.toLowerCase() }, { mobile }],
  }).lean();
  if (existingUser) {
    const conflictField = existingUser.email === email.toLowerCase() ? 'Email' : 'Mobile number';
    throw new AppError(`${conflictField} is already registered`, 409, 'DUPLICATE_USER');
  }

  const code = await generateUniqueOrgCode(organizationName, organizationCode);

  const organization = await Organization.create({
    name: organizationName.trim(),
    code,
    type: organizationType,
    email: email.toLowerCase(),
    phone: mobile,
    isActive: true,
  });

  const user = new User({
    name: name.trim(),
    email: email.toLowerCase(),
    mobile,
    password,
    role: ROLES.MEETING_ADMIN,
    organizationId: organization._id,
    isActive: true,
    lastLoginAt: new Date(),
  });

  attachRefreshSession(res, user, req);
  await user.save();

  organization.createdBy = user._id;
  await organization.save();

  const accessToken = signAccessToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'ORG_SELF_REGISTERED',
    entityType: 'Organization',
    entityId: organization._id,
    after: { name: organization.name, code: organization.code, adminEmail: user.email },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Organization registered successfully',
    data: {
      accessToken,
      user: formatAuthUser(user),
      organization: { ...organization.toObject(), id: organization._id },
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const normalized = identifier.trim();

  const query = normalized.includes('@')
    ? { email: normalized.toLowerCase() }
    : { mobile: normalized };

  const user = await User.findOne(query).select(
    '+password +failedLoginAttempts +lockUntil +refreshTokens'
  );

  if (!user) {
    await recordAudit({
      action: 'LOGIN_FAILED',
      entityType: 'User',
      reason: 'Account not found',
      after: { identifier: normalized },
      req,
    });
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  if (user.isAccountLocked()) {
    const retryAfterMinutes = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
    throw new AppError(
      `Account temporarily locked due to repeated failed login attempts. Try again in ${retryAfterMinutes} minute(s).`,
      423,
      'ACCOUNT_LOCKED'
    );
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account is deactivated. Please contact an administrator.',
      403,
      'ACCOUNT_DEACTIVATED'
    );
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

    if (user.failedLoginAttempts >= env.maxFailedLoginAttempts) {
      user.lockUntil = new Date(Date.now() + env.accountLockMinutes * 60 * 1000);
      await user.save();

      await recordAudit({
        actorId: user._id,
        action: 'ACCOUNT_LOCKED',
        entityType: 'User',
        entityId: user._id,
        reason: `Exceeded ${env.maxFailedLoginAttempts} failed login attempts`,
        req,
      });

      throw new AppError(
        `Account locked for ${env.accountLockMinutes} minutes due to multiple failed attempts.`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    await user.save();
    await recordAudit({
      actorId: user._id,
      action: 'LOGIN_FAILED',
      entityType: 'User',
      entityId: user._id,
      reason: 'Invalid password',
      req,
    });

    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  attachRefreshSession(res, user, req);
  await user.save();

  const accessToken = signAccessToken(user);

  const auditAction =
    user.role === ROLES.MEMBER ? 'USER_LOGIN' : 'ADMIN_LOGIN';

  await recordAudit({
    actorId: user._id,
    action: auditAction,
    entityType: 'User',
    entityId: user._id,
    req,
  });

  return sendSuccess(res, {
    message: 'Login successful',
    data: {
      accessToken,
      user: formatAuthUser(user),
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawRefreshToken) {
    throw new AppError('Refresh token missing', 401, 'REFRESH_TOKEN_MISSING');
  }

  const incomingHash = hashToken(rawRefreshToken);
  const user = await User.findOne({
    'refreshTokens.tokenHash': incomingHash,
  }).select('+refreshTokens');

  if (!user) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    throw new AppError('Invalid or expired refresh session', 401, 'INVALID_REFRESH_TOKEN');
  }

  if (!user.isActive) {
    user.refreshTokens = [];
    await user.save();
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    throw new AppError('Account is deactivated', 403, 'ACCOUNT_DEACTIVATED');
  }

  const activeSessions = pruneExpiredSessions(user.refreshTokens);
  const matchingIndex = activeSessions.findIndex((s) => s.tokenHash === incomingHash);

  if (matchingIndex === -1) {
    user.refreshTokens = activeSessions;
    await user.save();
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    throw new AppError('Refresh session expired. Please log in again.', 401, 'REFRESH_EXPIRED');
  }

  // Rotate refresh token: remove used token before attaching new session
  activeSessions.splice(matchingIndex, 1);
  user.refreshTokens = activeSessions;
  attachRefreshSession(res, user, req);
  try {
    await user.save();
  } catch (err) {
    if (err.name === 'VersionError') {
      throw new AppError('Refresh session already rotated. Please retry.', 401, 'INVALID_REFRESH_TOKEN');
    }
    throw err;
  }

  const accessToken = signAccessToken(user);

  return sendSuccess(res, {
    message: 'Session refreshed',
    data: {
      accessToken,
      user: formatAuthUser(user),
    },
  });
});

const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (rawRefreshToken) {
    const incomingHash = hashToken(rawRefreshToken);
    await User.updateOne(
      { 'refreshTokens.tokenHash': incomingHash },
      { $pull: { refreshTokens: { tokenHash: incomingHash } } }
    );
  }

  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  return sendSuccess(res, { message: 'Logged out successfully' });
});

const logoutAll = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $set: { refreshTokens: [] } });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });

  await recordAudit({
    actorId: req.user._id,
    action: 'LOGOUT_ALL_SESSIONS',
    entityType: 'User',
    entityId: req.user._id,
    req,
  });

  return sendSuccess(res, { message: 'Logged out from all sessions' });
});

const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Current user fetched',
    data: {
      user: formatAuthUser(req.user),
    },
  });
});

const updateMe = asyncHandler(async (req, res) => {
  const { name, mobile } = req.body;
  const user = await User.findById(req.user._id);

  const before = { name: user.name, mobile: user.mobile };

  if (mobile && mobile !== user.mobile) {
    const existingMobile = await User.findOne({ mobile, _id: { $ne: user._id } }).lean();
    if (existingMobile) {
      throw new AppError('Mobile number is already in use', 409, 'DUPLICATE_MOBILE');
    }
    user.mobile = mobile;
  }

  if (name) {
    user.name = name;
  }

  await user.save();

  await recordAudit({
    actorId: user._id,
    action: 'PROFILE_UPDATED',
    entityType: 'User',
    entityId: user._id,
    before,
    after: { name: user.name, mobile: user.mobile },
    req,
  });

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: {
      user: formatAuthUser(user),
    },
  });
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password +refreshTokens');

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
  }

  user.password = newPassword;
  // Invalidate existing sessions and issue a fresh session for current client
  user.refreshTokens = [];
  attachRefreshSession(res, user, req);
  await user.save();

  const accessToken = signAccessToken(user);

  await recordAudit({
    actorId: user._id,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user._id,
    req,
  });

  return sendSuccess(res, {
    message: 'Password changed successfully',
    data: {
      accessToken,
      user: formatAuthUser(user),
    },
  });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, isActive: true });

  if (user) {
    const rawToken = generateSecureToken(32);
    user.passwordResetTokenHash = hashToken(rawToken);
    user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
    const delivery = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
    });

    await recordAudit({
      actorId: user._id,
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user._id,
      after: { deliveryStatus: delivery.status },
      req,
    });
  }

  return sendSuccess(res, {
    message:
      'If an active account matches that email address, password reset instructions have been processed.',
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpires +refreshTokens +failedLoginAttempts +lockUntil');

  if (!user) {
    throw new AppError('Reset token is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
  }

  if (!user.isActive) {
    throw new AppError('Account is deactivated', 403, 'ACCOUNT_DEACTIVATED');
  }

  user.password = newPassword;
  user.passwordResetTokenHash = null;
  user.passwordResetExpires = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.refreshTokens = [];
  await user.save();

  await recordAudit({
    actorId: user._id,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: user._id,
    req,
  });

  return sendSuccess(res, {
    message: 'Password has been reset successfully. You can now log in.',
  });
});

const selectMyOrganization = asyncHandler(async (req, res) => {
  const { organizationId } = req.body;
  const user = await User.findById(req.user._id);
  const member = await linkOrCreateMemberForOrg(user, organizationId);

  user.organizationId = organizationId;
  await user.save();

  await recordAudit({
    actorId: user._id,
    action: 'MEMBER_ORGANIZATION_SELECTED',
    entityType: 'User',
    entityId: user._id,
    after: { organizationId, memberId: member?.memberId },
    req,
  });

  return sendSuccess(res, {
    message: 'Organization updated successfully',
    data: {
      user: formatAuthUser(user),
      member: member ? { id: member._id, memberId: member.memberId, organizationId } : null,
    },
  });
});

module.exports = {
  getBootstrapStatus,
  bootstrapSuperAdmin,
  register,
  registerOrganization,
  login,
  refresh,
  logout,
  logoutAll,
  getMe,
  updateMe,
  selectMyOrganization,
  changePassword,
  forgotPassword,
  resetPassword,
};
