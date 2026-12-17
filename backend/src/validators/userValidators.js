const { z } = require('zod');
const { ALL_ROLES, PERMISSIONS } = require('../config/roles');
const { mobileRegex, passwordSchema } = require('./authValidators');

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ID format');

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional().default(''),
  role: z.enum(['all', ...ALL_ROLES]).optional().default('all'),
  status: z.enum(['all', 'active', 'inactive']).optional().default('all'),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  mobile: z.string().trim().regex(mobileRegex, 'Mobile number must be 10 to 15 digits'),
  password: passwordSchema,
  role: z.enum(ALL_ROLES),
  organizationId: objectIdSchema.nullable().optional(),
  customPermissions: z.array(z.enum(Object.values(PERMISSIONS))).optional().default([]),
  isActive: z.boolean().optional().default(true),
});

const updateUserRoleSchema = z.object({
  role: z.enum(ALL_ROLES),
  customPermissions: z.array(z.enum(Object.values(PERMISSIONS))).optional(),
  reason: z.string().trim().max(300).optional().default(''),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(300).optional().default(''),
});

const userIdParamSchema = z.object({
  id: objectIdSchema,
});

module.exports = {
  listUsersQuerySchema,
  createUserSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema,
};
