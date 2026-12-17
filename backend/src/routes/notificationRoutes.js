const express = require('express');
const notificationController = require('../controllers/notificationController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

// Meta WhatsApp Cloud API Webhook (unauthenticated callback verified via verify_token)
router.get('/webhooks/whatsapp', notificationController.verifyWhatsAppWebhook);
router.post('/webhooks/whatsapp', notificationController.handleWhatsAppWebhook);

// Admin Notification Center
router.use(protect);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.get('/config-status', notificationController.getNotificationConfigStatus);
router.get('/', notificationController.listNotifications);
router.post('/send', notificationController.sendBulkOrCustomNotification);
router.post('/meetings/:meetingId/absent', notificationController.sendAbsentNotificationsForMeeting);
router.post('/:id/retry', notificationController.retryFailedNotification);
router.post('/:id/mark-manual-sent', notificationController.markManualWhatsAppSent);

module.exports = router;
