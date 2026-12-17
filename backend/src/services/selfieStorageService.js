const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const BASE_DIR = path.resolve(process.cwd(), env.storage.selfieDir);

function ensureStorageDir() {
  if (!fs.existsSync(BASE_DIR)) {
    fs.mkdirSync(BASE_DIR, { recursive: true });
  }
}

function saveSelfieBuffer({ buffer, mimeType, meetingId, identifier }) {
  ensureStorageDir();
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  const safeId = String(identifier || 'attendee').replace(/[^a-zA-Z0-9_-]/g, '');
  const key = `${meetingId}_${safeId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = path.join(BASE_DIR, key);
  fs.writeFileSync(fullPath, buffer);
  return key;
}

function createSignedSelfiePath(storageKey) {
  if (!storageKey) return '';
  const expires = Math.floor(Date.now() / 1000) + env.storage.signedUrlTtlSeconds;
  const payload = `${storageKey}:${expires}`;
  const sig = crypto
    .createHmac('sha256', env.selfieSigningSecret)
    .update(payload)
    .digest('hex');
  return `/api/v1/attendance/selfie/${encodeURIComponent(storageKey)}?expires=${expires}&sig=${sig}`;
}

function verifySignedSelfieAccess(storageKey, expires, sig) {
  if (!storageKey || !expires || !sig) {
    throw new AppError('Missing signed selfie parameters', 403, 'INVALID_SIGNATURE');
  }
  const expNum = Number(expires);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    throw new AppError('Signed selfie URL has expired', 403, 'SIGNATURE_EXPIRED');
  }
  const expectedSig = crypto
    .createHmac('sha256', env.selfieSigningSecret)
    .update(`${storageKey}:${expNum}`)
    .digest('hex');

  const a = Buffer.from(String(sig));
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError('Invalid selfie signature', 403, 'INVALID_SIGNATURE');
  }

  const safeKey = path.basename(storageKey);
  const fullPath = path.join(BASE_DIR, safeKey);
  if (!fs.existsSync(fullPath)) {
    throw new AppError('Selfie image not found', 404, 'SELFIE_NOT_FOUND');
  }
  return fullPath;
}

module.exports = {
  saveSelfieBuffer,
  createSignedSelfiePath,
  verifySignedSelfieAccess,
};
