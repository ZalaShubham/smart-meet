const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const { generateSecureToken, hashToken } = require('../src/utils/crypto');

const strongPass = 'SecurePass123!';

describe('SmartMeet Phase 1 — Auth, Security & Role Management', () => {
  it('GET /api/v1/health returns healthy status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });

  it('supports one-time Super Admin bootstrap and blocks subsequent bootstrap attempts', async () => {
    const statusBefore = await request(app).get('/api/v1/auth/bootstrap-status');
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.data.needsBootstrap).toBe(true);

    const bootstrapRes = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Root Admin',
      email: 'root@smartmeet.local',
      mobile: '+919999999901',
      password: strongPass,
    });

    expect(bootstrapRes.status).toBe(201);
    expect(bootstrapRes.body.data.user.role).toBe('super_admin');
    expect(bootstrapRes.body.data.user.password).toBeUndefined();
    expect(bootstrapRes.body.data.accessToken).toBeTruthy();

    const statusAfter = await request(app).get('/api/v1/auth/bootstrap-status');
    expect(statusAfter.body.data.needsBootstrap).toBe(false);

    const secondBootstrap = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Second Admin',
      email: 'second@smartmeet.local',
      mobile: '+919999999902',
      password: strongPass,
    });
    expect(secondBootstrap.status).toBe(403);
    expect(secondBootstrap.body.code).toBe('BOOTSTRAP_DISABLED');
  });

  it('registers members safely, prevents role escalation, and rejects duplicates', async () => {
    const regRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Rahul Sharma',
      email: 'rahul@example.com',
      mobile: '9876543210',
      password: strongPass,
      role: 'super_admin', // should be ignored/stripped
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.role).toBe('member');
    expect(regRes.body.data.user.password).toBeUndefined();

    const stored = await User.findOne({ email: 'rahul@example.com' }).select('+password');
    expect(stored.password).not.toBe(strongPass);
    expect(stored.password.startsWith('$2')).toBe(true);

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Rahul Duplicate',
      email: 'rahul@example.com',
      mobile: '9876543211',
      password: strongPass,
    });
    expect(dupRes.status).toBe(409);
  });

  it('logs in via email or mobile, rotates refresh tokens, and prevents replay', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Anita Verma',
      email: 'anita@example.com',
      mobile: '+919876500001',
      password: strongPass,
    });

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      identifier: '+919876500001',
      password: strongPass,
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    const cookies1 = loginRes.headers['set-cookie'];
    expect(cookies1).toBeDefined();

    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Replaying old cookie should be rejected after rotation
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies1);
    expect(replayRes.status).toBe(401);
  });

  it('locks account after repeated failed login attempts', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Lock Test User',
      email: 'locktest@example.com',
      mobile: '9000011111',
      password: strongPass,
    });

    for (let i = 0; i < 4; i += 1) {
      const failRes = await request(app).post('/api/v1/auth/login').send({
        identifier: 'locktest@example.com',
        password: 'WrongPassword1!',
      });
      expect(failRes.status).toBe(401);
    }

    const fifthRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'locktest@example.com',
      password: 'WrongPassword1!',
    });
    expect(fifthRes.status).toBe(423);
    expect(fifthRes.body.code).toBe('ACCOUNT_LOCKED');

    // Even valid password is blocked while locked
    const lockedLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'locktest@example.com',
      password: strongPass,
    });
    expect(lockedLogin.status).toBe(423);
  });

  it('enforces role-based permissions and account activation/deactivation', async () => {
    const adminBoot = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Super Admin',
      email: 'super@smartmeet.local',
      mobile: '9111111111',
      password: strongPass,
    });
    const superToken = adminBoot.body.data.accessToken;

    // Super Admin creates a Meeting Admin
    const createMeetingAdmin = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: 'Meeting Admin',
        email: 'madmin@smartmeet.local',
        mobile: '9222222222',
        password: strongPass,
        role: 'meeting_admin',
      });
    expect(createMeetingAdmin.status).toBe(201);

    // Member registers
    const memberReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Regular Member',
      email: 'member@smartmeet.local',
      mobile: '9333333333',
      password: strongPass,
    });
    const memberToken = memberReg.body.data.accessToken;
    const memberId = memberReg.body.data.user.id;

    // Member blocked from /users and /users/summary
    const memberUsersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberUsersRes.status).toBe(403);

    const memberSummaryRes = await request(app)
      .get('/api/v1/users/summary')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberSummaryRes.status).toBe(403);

    // Meeting Admin login
    const mAdminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'madmin@smartmeet.local',
      password: strongPass,
    });
    const mAdminToken = mAdminLogin.body.data.accessToken;

    // Meeting Admin allowed on /summary, blocked on /users list
    const mAdminSummary = await request(app)
      .get('/api/v1/users/summary')
      .set('Authorization', `Bearer ${mAdminToken}`);
    expect(mAdminSummary.status).toBe(200);

    const mAdminUsers = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${mAdminToken}`);
    expect(mAdminUsers.status).toBe(403);

    // Super Admin deactivates Member
    const deactivateRes = await request(app)
      .patch(`/api/v1/users/${memberId}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ isActive: false, reason: 'Left organization' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.user.isActive).toBe(false);

    // Deactivated member cannot access /me or log in
    const deactivatedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(deactivatedMe.status).toBe(403);

    const deactivatedLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'member@smartmeet.local',
      password: strongPass,
    });
    expect(deactivatedLogin.status).toBe(403);
  });

  it('supports forgot and reset password securely', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Reset User',
      email: 'reset@example.com',
      mobile: '9444444444',
      password: strongPass,
    });

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'reset@example.com' });
    expect(forgotRes.status).toBe(200);

    // Simulate delivering reset token and verifying reset-password endpoint
    const rawToken = generateSecureToken(32);
    await User.updateOne(
      { email: 'reset@example.com' },
      {
        $set: {
          passwordResetTokenHash: hashToken(rawToken),
          passwordResetExpires: new Date(Date.now() + 10 * 60 * 1000),
        },
      }
    );

    const newPassword = 'NewStrongPassword9!';
    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: rawToken,
      newPassword,
    });
    expect(resetRes.status).toBe(200);

    // Old password fails, new password works
    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'reset@example.com',
      password: strongPass,
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'reset@example.com',
      password: newPassword,
    });
    expect(newLogin.status).toBe(200);
  });

  it('sanitizes NoSQL operator payloads and rejects invalid tokens', async () => {
    const noSqlRes = await request(app).post('/api/v1/auth/login').send({
      identifier: { $ne: '' },
      password: strongPass,
    });
    expect(noSqlRes.status).toBe(400);

    const invalidAuth = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.valid.jwt');
    expect(invalidAuth.status).toBe(401);
  });

  it('registers an organization with a scoped meeting_admin account', async () => {
    const res = await request(app).post('/api/v1/auth/register-organization').send({
      organizationName: 'Sunrise Society',
      organizationType: 'society',
      organizationCode: 'SUN-01',
      name: 'Society Secretary',
      email: 'secretary@sunrise.org',
      mobile: '9555555555',
      password: strongPass,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('meeting_admin');
    expect(res.body.data.organization.code).toBe('SUN-01');
    expect(res.body.data.user.organizationId).toBe(res.body.data.organization.id);

    // Org Admin can list only their own organization
    const orgList = await request(app)
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(orgList.status).toBe(200);
    expect(orgList.body.data.items.length).toBe(1);
    expect(orgList.body.data.items[0].code).toBe('SUN-01');
  });
});
