const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(protect);

// Member self-service history & score
router.get('/my-history', analyticsController.getMyAttendanceHistory);

// Admin routes
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.post('/meetings/:meetingId/detect-absent', analyticsController.detectAbsentForMeeting);
router.get('/absent', analyticsController.listAbsentMembers);
router.get('/present', analyticsController.listPresentMembers);
router.get('/summaries', analyticsController.listAttendanceSummaries);
router.post('/repeat-absentees/:memberId/follow-up', analyticsController.addRepeatAbsenteeFollowUp);
router.get('/dashboard', analyticsController.getAnalyticsDashboard);

module.exports = router;
