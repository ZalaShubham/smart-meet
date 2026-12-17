const express = require('express');
const reportController = require('../controllers/reportController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(protect);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.get('/export', reportController.exportReport);

module.exports = router;
