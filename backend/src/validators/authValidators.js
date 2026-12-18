const { z } = require('zod');

const mobileRegex = /^\+?[0-9]{10,15}$/;
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  mobile: z
    .string()
    .trim()
    .regex(mobileRegex, 'Mobile number must be 10 to 15 digits (optional + prefix)'),
  password: passwordSchema,
  organizationId: z
    .string()
    .regex(/^[a-fA-F0-9]{24}$/, 'Invalid organization ID')
    .optional()
    .or(z.literal('')),
});

const registerOrganizationSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name must be at least 2 characters').max(120),
  organizationCode: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .optional()
    .or(z.literal('')),
  organizationType: z
    .enum(['organization', 'society', 'community', 'club', 'educational_institution', 'other'])
    .optional(),
  name: z.string().trim().min(2, 'Admin name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  mobile: z
    .string()
    .trim()
    .regex(mobileRegex, 'Mobile number must be 10 to 15 digits (optional + prefix)'),
  password: passwordSchema,
});

const selectOrganizationSchema = z.object({
  organizationId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Valid organization is required'),
});

const bootstrapAdminSchema = registerSchema;

const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Email or mobile number is required')
    .max(150),
  password: z.string().min(1, 'Password is required').max(128),
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    mobile: z.string().trim().regex(mobileRegex, 'Invalid mobile number format').optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Valid reset token is required'),
  newPassword: passwordSchema,
});

module.exports = {
  registerSchema,
  registerOrganizationSchema,
  selectOrganizationSchema,
  bootstrapAdminSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  mobileRegex,
  passwordSchema,
};
