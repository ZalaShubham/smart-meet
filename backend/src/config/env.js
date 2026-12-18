const dotenv = require('dotenv');

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';
const isProd = process.env.NODE_ENV === 'production';

function requireEnv(name, devFallback) {
  const value = process.env[name];
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  if (isProd) {
    throw new Error(`Missing required environment variable in production: ${name}`);
  }
  return devFallback;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: Number(process.env.PORT) || 5000,
  appName: process.env.APP_NAME || 'SmartMeet',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: requireEnv('MONGO_URI', 'mongodb://127.0.0.1:27017/smartmeet'),
  jwtAccessSecret: requireEnv(
    'JWT_ACCESS_SECRET',
    isTest ? 'test-access-secret-key-min-32-chars-0001' : 'dev-only-access-secret-change-in-env-0001'
  ),
  jwtRefreshSecret: requireEnv(
    'JWT_REFRESH_SECRET',
    isTest ? 'test-refresh-secret-key-min-32-chars-0002' : 'dev-only-refresh-secret-change-in-env-0002'
  ),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS) || 7,
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || (isTest ? 4 : 12),
  maxFailedLoginAttempts: Number(process.env.MAX_FAILED_LOGIN_ATTEMPTS) || 5,
  accountLockMinutes: Number(process.env.ACCOUNT_LOCK_MINUTES) || 15,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 200,
  authRateLimitMaxRequests: Number(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS) || 25,
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
  cookieSameSite: process.env.COOKIE_SAME_SITE || (isProd ? 'strict' : 'lax'),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'SmartMeet <no-reply@smartmeet.local>',
  },
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  selfieSigningSecret: requireEnv(
    'SELFIE_SIGNING_SECRET',
    isTest ? 'test-selfie-signing-secret-0003' : 'dev-only-selfie-signing-secret-0003'
  ),
  storage: {
    selfieDir: process.env.SELFIE_STORAGE_DIR || 'private_uploads/selfies',
    signedUrlTtlSeconds: Number(process.env.SIGNED_URL_TTL_SECONDS) || 300,
  },
  webauthn: {
    rpName: process.env.WEBAUTHN_RP_NAME || 'SmartMeet',
    rpId: process.env.WEBAUTHN_RP_ID || 'localhost',
    origin: process.env.WEBAUTHN_ORIGIN || process.env.CLIENT_URL || 'http://localhost:5173',
  },
  face: {
    enabled: process.env.FACE_RECOGNITION_ENABLED !== 'false',
    enrollmentEnabled: process.env.FACE_ENROLLMENT_ENABLED !== 'false',
    livenessEnabled: process.env.FACE_LIVENESS_ENABLED !== 'false',
    modelVersion: process.env.FACE_MODEL_VERSION || 'human-3.3.6-v1',
    matchThreshold:
      process.env.FACE_MATCH_THRESHOLD && process.env.FACE_MATCH_THRESHOLD.trim() !== ''
        ? Number(process.env.FACE_MATCH_THRESHOLD)
        : null,
    encryptionKey: requireEnv(
      'FACE_ENCRYPTION_KEY',
      isTest
        ? '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
        : 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'
    ),
    challengeExpirySeconds: Number(process.env.FACE_CHALLENGE_EXPIRY_SECONDS) || 60,
    maxAttempts: Number(process.env.FACE_MAX_ATTEMPTS) || 3,
  },
};

module.exports = env;
