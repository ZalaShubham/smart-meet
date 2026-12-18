const path = require('path');
const multer = require('multer');
const AppError = require('../utils/AppError');

const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.csv']);
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_SELFIE_BYTES = 4 * 1024 * 1024;

const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        new AppError('Only .xlsx and .csv files are supported for member import', 400, 'INVALID_FILE_TYPE')
      );
    }
    return cb(null, true);
  },
});

const selfieUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_SELFIE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(
        new AppError('Only JPEG, PNG, or WEBP selfie images are allowed', 400, 'INVALID_IMAGE_TYPE')
      );
    }
    return cb(null, true);
  },
});

const faceSamplesUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_SELFIE_BYTES,
    files: 5,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(
        new AppError('Only JPEG, PNG, or WEBP face images are allowed', 400, 'INVALID_IMAGE_TYPE')
      );
    }
    return cb(null, true);
  },
});

module.exports = {
  spreadsheetUpload,
  selfieUpload,
  faceSamplesUpload,
};
