const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const ALGORITHM = 'aes-256-gcm';

function getKeyBuffer() {
  const raw = env.face.encryptionKey;
  if (!raw || raw.length < 32) {
    throw new AppError('Face encryption key is not configured properly', 500, 'BIOMETRIC_KEY_ERROR');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptEmbedding(embeddingVector) {
  if (!Array.isArray(embeddingVector) || embeddingVector.length === 0) {
    throw new AppError('Invalid embedding vector for encryption', 400, 'INVALID_EMBEDDING');
  }
  const key = getKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(embeddingVector), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptEmbedding(encryptedObj) {
  if (!encryptedObj?.iv || !encryptedObj?.authTag || !encryptedObj?.ciphertext) {
    throw new AppError('Corrupted encrypted biometric template', 500, 'DECRYPT_ERROR');
  }
  const key = getKeyBuffer();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(encryptedObj.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(encryptedObj.authTag, 'base64'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedObj.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}

module.exports = {
  encryptEmbedding,
  decryptEmbedding,
};
