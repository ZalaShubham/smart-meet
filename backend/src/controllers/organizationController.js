const Organization = require('../models/Organization');
const Member = require('../models/Member');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const listPublicOrganizations = asyncHandler(async (_req, res) => {
  const orgs = await Organization.find({ isActive: true })
    .select('name code type')
    .sort({ name: 1 })
    .limit(200)
    .lean();

  return sendSuccess(res, {
    message: 'Active organizations retrieved',
    data: { items: orgs.map((o) => ({ ...o, id: o._id })) },
  });
});

const listOrganizations = asyncHandler(async (req, res) => {
  const { page, limit, search, status } = req.query;

  const filter = {};
  if (req.user?.role === 'meeting_admin' && req.user?.organizationId) {
    filter._id = req.user.organizationId;
  }
  if (status === 'active') filter.isActive = true;
  if (status === 'inactive') filter.isActive = false;

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { email: regex }];
  }

  const skip = (page - 1) * limit;
  const [orgs, total] = await Promise.all([
    Organization.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Organization.countDocuments(filter),
  ]);

  const orgIds = orgs.map((o) => o._id);
  const memberCounts = orgIds.length
    ? await Member.aggregate([
        { $match: { organizationId: { $in: orgIds } } },
        {
          $group: {
            _id: '$organizationId',
            totalMembers: { $sum: 1 },
            activeMembers: {
              $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
            },
          },
        },
      ])
    : [];

  const countsMap = new Map(memberCounts.map((c) => [c._id.toString(), c]));

  const items = orgs.map((org) => {
    const stats = countsMap.get(org._id.toString()) || { totalMembers: 0, activeMembers: 0 };
    return {
      ...org,
      id: org._id,
      totalMembers: stats.totalMembers,
      activeMembers: stats.activeMembers,
    };
  });

  return sendSuccess(res, {
    message: 'Organizations retrieved',
    data: { items },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

const createOrganization = asyncHandler(async (req, res) => {
  const payload = req.body;
  const existing = await Organization.findOne({ code: payload.code }).lean();
  if (existing) {
    throw new AppError(
      `Organization code "${payload.code}" is already in use`,
      409,
      'DUPLICATE_ORG_CODE'
    );
  }

  const org = await Organization.create({
    ...payload,
    createdBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'ORGANIZATION_CREATED',
    entityType: 'Organization',
    entityId: org._id,
    after: { name: org.name, code: org.code, type: org.type },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Organization created successfully',
    data: { organization: { ...org.toObject(), id: org._id } },
  });
});

const updateOrganization = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const org = await Organization.findById(id);
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');
  }

  if (req.body.code && req.body.code !== org.code) {
    const duplicate = await Organization.findOne({
      code: req.body.code,
      _id: { $ne: id },
    }).lean();
    if (duplicate) {
      throw new AppError('Organization code already exists', 409, 'DUPLICATE_ORG_CODE');
    }
  }

  const before = { name: org.name, code: org.code, type: org.type, isActive: org.isActive };
  Object.assign(org, req.body);
  await org.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'ORGANIZATION_UPDATED',
    entityType: 'Organization',
    entityId: org._id,
    before,
    after: { name: org.name, code: org.code, type: org.type, isActive: org.isActive },
    req,
  });

  return sendSuccess(res, {
    message: 'Organization updated successfully',
    data: { organization: { ...org.toObject(), id: org._id } },
  });
});

module.exports = {
  listPublicOrganizations,
  listOrganizations,
  createOrganization,
  updateOrganization,
};
