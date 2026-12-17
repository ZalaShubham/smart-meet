const dotenv = require('dotenv');
dotenv.config();

const { connectDB, disconnectDB } = require('../config/db');
const env = require('../config/env');
const User = require('../models/User');
const { ROLES } = require('../config/roles');

async function seedSuperAdmin() {
  const name = process.env.SEED_ADMIN_NAME || 'System Super Admin';
  const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const mobile = (process.env.SEED_ADMIN_MOBILE || '').trim();
  const password = process.env.SEED_ADMIN_PASSWORD || '';

  if (!email || !mobile || !password) {
    throw new Error(
      'SEED_ADMIN_EMAIL, SEED_ADMIN_MOBILE, and SEED_ADMIN_PASSWORD must be set in .env'
    );
  }

  await connectDB(env.mongoUri);

  const existing = await User.findOne({ $or: [{ email }, { mobile }] });
  if (existing) {
    console.log(`[Seed] Super Admin already exists (${existing.email}). No changes made.`);
    await disconnectDB();
    return;
  }

  const admin = await User.create({
    name,
    email,
    mobile,
    password,
    role: ROLES.SUPER_ADMIN,
    isActive: true,
  });

  console.log(`[Seed] Created Super Admin: ${admin.email} (id: ${admin._id})`);
  await disconnectDB();
}

seedSuperAdmin().catch(async (err) => {
  console.error('[Seed] Failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
