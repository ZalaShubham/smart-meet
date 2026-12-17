const express = require('express');
const attendanceController = require('../controllers/attendanceController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { selfieUpload } = require('../middleware/uploadMiddleware');
const { authRateLimiter } = require('../middleware/rateLimitMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

// Public / Mobile Check-in endpoints (protected by QR cryptographic token + rate limiting)
router.get('/qr/verify', authRateLimiter, attendanceController.verifyQRToken);
router.post(
  '/check-in',
  authRateLimiter,
  selfieUpload.single('selfie'),
  attendanceController.submitCheckIn
);

// Signed private selfie access (HMAC-SHA256 verified with short TTL)
router.get('/selfie/:key', attendanceController.getSignedSelfie);

// Admin routes
router.use(protect);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.post('/meeting/:meetingId/qr/start', attendanceController.startOrRotateQR);
router.post('/meeting/:meetingId/qr/stop', attendanceController.stopAttendance);
router.get('/meeting/:meetingId', attendanceController.getMeetingLiveAttendance);
router.patch('/:id/review', attendanceController.reviewAttendance);
router.post('/manual', attendanceController.manualMarkAttendance);

module.exports = router;
