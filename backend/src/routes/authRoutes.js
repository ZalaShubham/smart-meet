const express = require('express');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { authRateLimiter } = require('../middleware/rateLimitMiddleware');
const {
  registerSchema,
  registerOrganizationSchema,
  selectOrganizationSchema,
  bootstrapAdminSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require('../validators/authValidators');

const router = express.Router();

router.get('/bootstrap-status', authController.getBootstrapStatus);
router.post('/bootstrap', authRateLimiter, validate(bootstrapAdminSchema), authController.bootstrapSuperAdmin);

router.post('/register', authRateLimiter, validate(registerSchema), authController.register);
router.post(
  '/register-organization',
  authRateLimiter,
  validate(registerOrganizationSchema),
  authController.registerOrganization
);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authRateLimiter, authController.refresh);
router.post('/logout', authController.logout);
router.post('/forgot-password', authRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);

router.get('/me', protect, authController.getMe);
router.patch('/me', protect, validate(updateProfileSchema), authController.updateMe);
router.post('/select-organization', protect, validate(selectOrganizationSchema), authController.selectMyOrganization);
router.patch('/change-password', protect, validate(changePasswordSchema), authController.changePassword);
router.post('/logout-all', protect, authController.logoutAll);

module.exports = router;
