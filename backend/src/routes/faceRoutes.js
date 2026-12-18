const express = require('express');
const faceController = require('../controllers/faceController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { faceSamplesUpload, selfieUpload } = require('../middleware/uploadMiddleware');
const { authRateLimiter } = require('../middleware/rateLimitMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(protect);

router.get('/status', faceController.getFaceStatus);
router.post(
  '/enroll',
  authRateLimiter,
  faceSamplesUpload.array('samples', 5),
  faceController.enrollFace
);
router.post('/challenge', authRateLimiter, faceController.createChallenge);
router.post(
  '/liveness',
  authRateLimiter,
  selfieUpload.single('keyframe'),
  faceController.submitLiveness
);
router.post(
  '/verify',
  authRateLimiter,
  selfieUpload.single('image'),
  faceController.verifyFace
);
router.delete('/profile', faceController.deleteFaceProfile);

// Admin Face Verification Dashboard & Manual Review
router.get(
  '/history',
  authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN),
  faceController.getFaceVerificationHistory
);
router.patch(
  '/history/:id/review',
  authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN),
  faceController.reviewFaceVerificationLog
);

module.exports = router;
