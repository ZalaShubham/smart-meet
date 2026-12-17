const express = require('express');
const passkeyController = require('../controllers/passkeyController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/', passkeyController.listMyPasskeys);
router.post('/register/options', passkeyController.getRegistrationOptions);
router.post('/register/verify', passkeyController.verifyRegistration);
router.post('/auth/options', passkeyController.getAuthenticationOptions);
router.post('/auth/verify', passkeyController.verifyAuthentication);

module.exports = router;
