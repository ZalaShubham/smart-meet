const { z } = require('zod');

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ID format');

const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Organization name is required').max(150),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Code may only contain letters, numbers, hyphens, and underscores')
    .transform((v) => v.toUpperCase()),
  type: z
    .enum(['organization', 'society', 'community', 'club', 'educational', 'other'])
    .optional()
    .default('organization'),
  email: z.string().trim().email('Valid email required').toLowerCase().optional().or(z.literal('')),
  phone: z.string().trim().max(25).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

const updateOrganizationSchema = createOrganizationSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

const listOrganizationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional().default(''),
  status: z.enum(['all', 'active', 'inactive']).optional().default('all'),
});

const orgIdParamSchema = z.object({
  id: objectIdSchema,
});

module.exports = {
  createOrganizationSchema,
  updateOrganizationSchema,
  listOrganizationsQuerySchema,
  orgIdParamSchema,
};
