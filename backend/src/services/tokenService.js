const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { generateSecureToken, hashToken } = require('../utils/crypto');

const REFRESH_COOKIE_NAME = 'smartmeet_refresh_token';

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: 'access',
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/api/v1/auth',
    maxAge: env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
  };
}

function createRefreshSession(meta = {}) {
  const rawToken = generateSecureToken(48);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000);

  return {
    rawToken,
    sessionRecord: {
      tokenHash,
      expiresAt,
      createdAt: new Date(),
      userAgent: (meta.userAgent || '').slice(0, 250),
      ip: (meta.ip || '').slice(0, 64),
    },
  };
}

function pruneExpiredSessions(sessions = []) {
  const now = Date.now();
  return sessions.filter((s) => s.expiresAt && new Date(s.expiresAt).getTime() > now);
}

module.exports = {
  REFRESH_COOKIE_NAME,
  signAccessToken,
  getRefreshCookieOptions,
  createRefreshSession,
  pruneExpiredSessions,
};
