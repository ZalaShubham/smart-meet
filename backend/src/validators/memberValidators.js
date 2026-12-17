const { z } = require('zod');
const { mobileRegex } = require('./authValidators');

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ID format');

const createMemberSchema = z.object({
  memberId: z
    .string()
    .trim()
    .min(2, 'Member ID must be at least 2 characters')
    .max(40)
    .transform((v) => v.toUpperCase()),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Invalid email address').toLowerCase().optional().or(z.literal('')),
  mobile: z.string().trim().regex(mobileRegex, 'Mobile number must be 10–15 digits'),
  organizationId: objectIdSchema,
  status: z.enum(['active', 'inactive', 'suspended']).optional().default('active'),
  registrationDate: z.coerce.date().optional(),
  notes: z.string().trim().max(300).optional().default(''),
});

const updateMemberSchema = createMemberSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

const listMembersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional().default(''),
  organizationId: z.string().optional().default('all'),
  status: z.enum(['all', 'active', 'inactive', 'suspended']).optional().default('all'),
  format: z.enum(['xlsx', 'csv']).optional().default('xlsx'),
});

const bulkStatusSchema = z.object({
  memberIds: z.array(objectIdSchema).min(1, 'Select at least one member').max(500),
  status: z.enum(['active', 'inactive', 'suspended']),
  reason: z.string().trim().max(300).optional().default(''),
});

const createGuestSchema = z.object({
  organizationId: objectIdSchema,
  fullName: z.string().trim().min(2, 'Guest name is required').max(120),
  mobile: z.string().trim().regex(mobileRegex, 'Mobile number must be 10–15 digits'),
  email: z.string().trim().email('Invalid email').toLowerCase().optional().or(z.literal('')),
  purpose: z.string().trim().max(200).optional().default(''),
  invitedByName: z.string().trim().max(120).optional().default(''),
  expiresAt: z.coerce.date().nullable().optional(),
});

const idParamSchema = z.object({
  id: objectIdSchema,
});

module.exports = {
  createMemberSchema,
  updateMemberSchema,
  listMembersQuerySchema,
  bulkStatusSchema,
  createGuestSchema,
  idParamSchema,
};
