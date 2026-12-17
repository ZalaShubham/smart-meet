const Member = require('../models/Member');
const Organization = require('../models/Organization');
const GuestAttendee = require('../models/GuestAttendee');
const { ROLES } = require('../config/roles');
const AppError = require('../utils/AppError');
const { generateUniqueMemberId } = require('../utils/memberIdGenerator');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');
const {
  importMembersFromBuffer,
  generateMembersExportBuffer,
  generateImportTemplateBuffer,
} = require('../services/memberImportExportService');

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildMemberFilter(query, user) {
  const { search, organizationId, status } = query;
  const filter = {};

  // Meeting Admins assigned to an organization can only see their own organization's members
  if (user?.role === ROLES.MEETING_ADMIN && user?.organizationId) {
    filter.organizationId = user.organizationId;
  } else if (organizationId && organizationId !== 'all') {
    filter.organizationId = organizationId;
  }

  if (status && status !== 'all') {
    filter.status = status;
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { fullName: regex },
      { memberId: regex },
      { email: regex },
      { mobile: regex },
    ];
  }
  return filter;
}

const listMembers = asyncHandler(async (req, res) => {
  const { page, limit } = req.query;
  const filter = buildMemberFilter(req.query, req.user);
  const skip = (page - 1) * limit;

  const [members, total] = await Promise.all([
    Member.find(filter)
      .populate('organizationId', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Member.countDocuments(filter),
  ]);

  const items = members.map((m) => ({ ...m, id: m._id }));

  return sendSuccess(res, {
    message: 'Members retrieved',
    data: { items },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const createMember = asyncHandler(async (req, res) => {
  const payload = { ...req.body };

  const org = await Organization.findById(payload.organizationId).lean();
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');
  }

  if (!payload.memberId) {
    payload.memberId = await generateUniqueMemberId(
      payload.fullName,
      payload.mobile,
      payload.organizationId
    );
  }

  const duplicate = await Member.findOne({
    organizationId: payload.organizationId,
    $or: [{ memberId: payload.memberId }, { mobile: payload.mobile }],
  }).lean();

  if (duplicate) {
    const conflictField =
      duplicate.memberId === payload.memberId ? 'Member ID' : 'Mobile number';
    throw new AppError(
      `Duplicate ${conflictField} already exists in ${org.name}`,
      409,
      'DUPLICATE_MEMBER'
    );
  }

  const member = await Member.create({
    ...payload,
    createdBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'MEMBER_CREATED',
    entityType: 'Member',
    entityId: member._id,
    after: {
      memberId: member.memberId,
      fullName: member.fullName,
      organizationId: member.organizationId,
    },
    req,
  });

  const populated = await Member.findById(member._id)
    .populate('organizationId', 'name code')
    .lean();

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Member added successfully',
    data: { member: { ...populated, id: populated._id } },
  });
});

const updateMember = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const member = await Member.findById(id);
  if (!member) {
    throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');
  }

  const targetOrgId = req.body.organizationId || member.organizationId;
  const nextMemberId = req.body.memberId || member.memberId;
  const nextMobile = req.body.mobile || member.mobile;

  const duplicate = await Member.findOne({
    _id: { $ne: id },
    organizationId: targetOrgId,
    $or: [{ memberId: nextMemberId }, { mobile: nextMobile }],
  }).lean();

  if (duplicate) {
    const conflictField =
      duplicate.memberId === nextMemberId ? 'Member ID' : 'Mobile number';
    throw new AppError(
      `Duplicate ${conflictField} already exists in this organization`,
      409,
      'DUPLICATE_MEMBER'
    );
  }

  const before = {
    memberId: member.memberId,
    fullName: member.fullName,
    mobile: member.mobile,
    status: member.status,
  };

  Object.assign(member, req.body);
  await member.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'MEMBER_UPDATED',
    entityType: 'Member',
    entityId: member._id,
    before,
    after: {
      memberId: member.memberId,
      fullName: member.fullName,
      mobile: member.mobile,
      status: member.status,
    },
    req,
  });

  const populated = await Member.findById(member._id)
    .populate('organizationId', 'name code')
    .lean();

  return sendSuccess(res, {
    message: 'Member updated successfully',
    data: { member: { ...populated, id: populated._id } },
  });
});

const bulkUpdateMemberStatus = asyncHandler(async (req, res) => {
  const { memberIds, status, reason } = req.body;

  const result = await Member.updateMany(
    { _id: { $in: memberIds } },
    { $set: { status } }
  );

  await recordAudit({
    actorId: req.user._id,
    action: 'MEMBERS_BULK_STATUS_UPDATED',
    entityType: 'Member',
    reason,
    after: { count: result.modifiedCount, status },
    req,
  });

  return sendSuccess(res, {
    message: `Updated status to "${status}" for ${result.modifiedCount} member(s)`,
    data: { modifiedCount: result.modifiedCount },
  });
});

const importMembers = asyncHandler(async (req, res) => {
  const { organizationId } = req.body;
  if (!organizationId || !/^[a-fA-F0-9]{24}$/.test(organizationId)) {
    throw new AppError('Valid organizationId is required for import', 400, 'VALIDATION_ERROR');
  }

  const org = await Organization.findById(organizationId).lean();
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');
  }

  if (!req.file) {
    throw new AppError('Please upload an .xlsx or .csv file', 400, 'FILE_REQUIRED');
  }

  const report = await importMembersFromBuffer({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    organizationId,
    actorId: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'MEMBERS_IMPORTED',
    entityType: 'Organization',
    entityId: org._id,
    after: {
      filename: req.file.originalname,
      insertedCount: report.insertedCount,
      skippedDuplicateCount: report.skippedDuplicateCount,
      validationErrorCount: report.validationErrorCount,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `Imported ${report.insertedCount} member(s) into ${org.name}`,
    data: report,
  });
});

const exportMembers = asyncHandler(async (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
  const filter = buildMemberFilter(req.query, req.user);

  const file = await generateMembersExportBuffer({ filter, format });

  await recordAudit({
    actorId: req.user._id,
    action: 'MEMBERS_EXPORTED',
    entityType: 'Member',
    after: { format },
    req,
  });

  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  return res.send(file.buffer);
});

const downloadImportTemplate = asyncHandler(async (_req, res) => {
  const buffer = await generateImportTemplateBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="smartmeet-members-template.xlsx"');
  return res.send(buffer);
});

// Temporary Guest Attendees (kept separate from regular members)
const listGuests = asyncHandler(async (req, res) => {
  const { organizationId } = req.query;
  const filter = {};
  if (req.user?.role === ROLES.MEETING_ADMIN && req.user?.organizationId) {
    filter.organizationId = req.user.organizationId;
  } else if (organizationId && organizationId !== 'all') {
    filter.organizationId = organizationId;
  }

  const guests = await GuestAttendee.find(filter)
    .populate('organizationId', 'name code')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return sendSuccess(res, {
    message: 'Guest attendees retrieved',
    data: { items: guests.map((g) => ({ ...g, id: g._id })) },
  });
});

const createGuest = asyncHandler(async (req, res) => {
  const payload = req.body;
  const org = await Organization.findById(payload.organizationId).lean();
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');
  }

  const guest = await GuestAttendee.create({
    ...payload,
    createdBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'GUEST_ATTENDEE_CREATED',
    entityType: 'GuestAttendee',
    entityId: guest._id,
    after: { fullName: guest.fullName, mobile: guest.mobile, organizationId: guest.organizationId },
    req,
  });

  const populated = await GuestAttendee.findById(guest._id)
    .populate('organizationId', 'name code')
    .lean();

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Temporary guest attendee added',
    data: { guest: { ...populated, id: populated._id } },
  });
});

module.exports = {
  listMembers,
  createMember,
  updateMember,
  bulkUpdateMemberStatus,
  importMembers,
  exportMembers,
  downloadImportTemplate,
  listGuests,
  createGuest,
};
