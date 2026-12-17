const express = require('express');
const userController = require('../controllers/userController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const {
  listUsersQuerySchema,
  createUserSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema,
} = require('../validators/userValidators');

const router = express.Router();

router.use(protect);

router.get(
  '/roles-permissions',
  authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN),
  userController.getRoleMatrix
);

router.get(
  '/summary',
  authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN),
  userController.getUsersSummary
);

router.get(
  '/',
  authorize(ROLES.SUPER_ADMIN),
  validate(listUsersQuerySchema, 'query'),
  userController.listUsers
);

router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN),
  validate(createUserSchema),
  userController.createUser
);

router.patch(
  '/:id/role',
  authorize(ROLES.SUPER_ADMIN),
  validate(userIdParamSchema, 'params'),
  validate(updateUserRoleSchema),
  userController.updateUserRole
);

router.patch(
  '/:id/status',
  authorize(ROLES.SUPER_ADMIN),
  validate(userIdParamSchema, 'params'),
  validate(updateUserStatusSchema),
  userController.updateUserStatus
);

module.exports = router;
