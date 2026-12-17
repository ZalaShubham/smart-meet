const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { getEffectivePermissions } = require('../config/roles');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const protect = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Authentication token missing', 401, 'UNAUTHORIZED');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtAccessSecret);
  } catch (err) {
    const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
    throw new AppError('Invalid or expired access token', 401, code);
  }

  if (decoded.type !== 'access') {
    throw new AppError('Invalid token type', 401, 'INVALID_TOKEN');
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new AppError('User account no longer exists', 401, 'UNAUTHORIZED');
  }

  if (!user.isActive) {
    throw new AppError('Account is deactivated. Contact an administrator.', 403, 'ACCOUNT_DEACTIVATED');
  }

  if (user.passwordChangedAt && decoded.iat) {
    const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
    if (decoded.iat < changedAtSec) {
      throw new AppError('Session invalidated after password change. Please log in again.', 401, 'TOKEN_REVOKED');
    }
  }

  req.user = user;
  req.userPermissions = getEffectivePermissions(user.role, user.customPermissions);
  next();
});

function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

function requirePermission(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    const granted = req.userPermissions || [];
    const hasAll = requiredPermissions.every((perm) => granted.includes(perm));
    if (!hasAll) {
      return next(new AppError('Insufficient permissions for this resource', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = {
  protect,
  authorize,
  requirePermission,
};
