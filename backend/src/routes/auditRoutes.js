const express = require('express');
const auditController = require('../controllers/auditController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(protect);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.get('/', auditController.listAuditLogs);

module.exports = router;
