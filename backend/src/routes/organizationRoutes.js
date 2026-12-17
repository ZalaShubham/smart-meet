const express = require('express');
const organizationController = require('../controllers/organizationController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const {
  createOrganizationSchema,
  updateOrganizationSchema,
  listOrganizationsQuerySchema,
  orgIdParamSchema,
} = require('../validators/organizationValidators');

const router = express.Router();

// Public list of active organizations for member registration & selection
router.get('/public', organizationController.listPublicOrganizations);

router.use(protect);

router.get(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN),
  validate(listOrganizationsQuerySchema, 'query'),
  organizationController.listOrganizations
);

router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN),
  validate(createOrganizationSchema),
  organizationController.createOrganization
);

router.patch(
  '/:id',
  authorize(ROLES.SUPER_ADMIN),
  validate(orgIdParamSchema, 'params'),
  validate(updateOrganizationSchema),
  organizationController.updateOrganization
);

module.exports = router;
