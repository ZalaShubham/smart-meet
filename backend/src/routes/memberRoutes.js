const express = require('express');
const memberController = require('../controllers/memberController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validateMiddleware');
const { spreadsheetUpload } = require('../middleware/uploadMiddleware');
const { ROLES } = require('../config/roles');
const {
  createMemberSchema,
  updateMemberSchema,
  listMembersQuerySchema,
  bulkStatusSchema,
  createGuestSchema,
  idParamSchema,
} = require('../validators/memberValidators');

const router = express.Router();

router.use(protect);
router.use(authorize(ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN));

router.get('/', validate(listMembersQuerySchema, 'query'), memberController.listMembers);
router.post('/', validate(createMemberSchema), memberController.createMember);
router.patch('/bulk-status', validate(bulkStatusSchema), memberController.bulkUpdateMemberStatus);

router.get('/import-template', memberController.downloadImportTemplate);
router.post('/import', spreadsheetUpload.single('file'), memberController.importMembers);
router.get('/export', validate(listMembersQuerySchema, 'query'), memberController.exportMembers);

router.get('/guests', memberController.listGuests);
router.post('/guests', validate(createGuestSchema), memberController.createGuest);

router.patch(
  '/:id',
  validate(idParamSchema, 'params'),
  validate(updateMemberSchema),
  memberController.updateMember
);

module.exports = router;
