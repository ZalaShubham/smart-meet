const express = require('express');
const meetingController = require('../controllers/meetingController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(protect);

// Member-facing route
router.get('/my/invitations', meetingController.getMyMeetingsAndInvitations);
router.patch(
  '/invitations/:invitationId',
  meetingController.updateInvitationExcuseOrRsvp
);

// Admin routes
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.get('/', meetingController.listMeetings);
router.get('/history', meetingController.getMeetingHistoryList);
router.post('/', meetingController.createMeeting);
router.get('/:id', meetingController.getMeeting);
router.get('/:id/history-details', meetingController.getMeetingHistoryDetails);
router.patch('/:id', meetingController.updateMeeting);
router.post('/:id/complete', meetingController.completeMeeting);
router.delete('/:id', meetingController.deleteMeeting);
router.post('/:id/duplicate', meetingController.duplicateMeeting);
router.post('/:id/invitations', meetingController.addInvitations);
router.post('/:id/send-invitations', meetingController.sendInvitations);

module.exports = router;
