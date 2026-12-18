const request = require('supertest');
const { PNG } = require('pngjs');
const app = require('../src/app');
const { faceSettings } = require('../src/config/faceConfig');
const faceRecognitionService = require('../src/services/faceRecognitionService');

const strongPass = 'SecurePass123!';

function createBlankPng(width = 120, height = 120) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 128;
    png.data[i + 1] = 128;
    png.data[i + 2] = 128;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe('Sub-Phases 5G & 5H — QR + Face + Liveness Integration & Admin Dashboard', () => {
  it('integrates face + liveness into QR check-in, supports biometric opt-out, and powers Admin review', async () => {
    const boot = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Super Admin',
      email: 'admin@smartmeet.local',
      mobile: '9111111111',
      password: strongPass,
    });
    const adminToken = boot.body.data.accessToken;

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Biometric Org', code: 'BIO-01', type: 'organization' });
    const org = orgRes.body.data.organization;

    // Member 1 (will enroll & pass)
    const m1Reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Shubham Zala',
      email: 'm1@bio.org',
      mobile: '+919016203218',
      password: strongPass,
      organizationId: org.id,
    });
    const m1Token = m1Reg.body.data.accessToken;

    // Member 2 (will decline biometrics)
    const m2Reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Ravi Patel',
      email: 'm2@bio.org',
      mobile: '+919016203219',
      password: strongPass,
      organizationId: org.id,
    });
    const m2Token = m2Reg.body.data.accessToken;

    const blankPng = createBlankPng();
    const personA = Array.from({ length: 128 }, (_, i) => Math.cos(i * 0.1));
    const spy = jest.spyOn(faceRecognitionService, 'extractSingleFaceFeatures');
    const origThreshold = faceSettings.matchThreshold;

    try {
      faceSettings.matchThreshold = 0.65;
      spy.mockResolvedValue({ status: 'OK', embedding: personA, boxScore: 0.95 });

      // Enroll M1
      const enrollRes = await request(app)
        .post('/api/face/enroll')
        .set('Authorization', `Bearer ${m1Token}`)
        .field('consentGiven', 'true')
        .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's2.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's3.png', contentType: 'image/png' });
      expect(enrollRes.status).toBe(201);

      // Create Meeting requiring Face + Liveness
      const meetRes = await request(app)
        .post('/api/v1/meetings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          organizationId: org.id,
          title: 'Biometric Verified Meeting',
          meetingDate: new Date().toISOString(),
          startTime: '10:00',
          endTime: '12:00',
          venue: 'Main Hall',
          requireFaceVerification: true,
          requireLiveness: true,
        });
      expect(meetRes.status).toBe(201);
      const meeting = meetRes.body.data.meeting;

      // Invite org members so M1 is an invited member
      const invRes = await request(app)
        .post(`/api/v1/meetings/${meeting.id}/invitations`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ inviteAllOrgMembers: true });
      expect(invRes.status).toBe(201);

      // Start QR
      const qrRes = await request(app)
        .post(`/api/v1/attendance/meeting/${meeting.id}/qr/start`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ validitySeconds: 180 });
      const rawToken = new URL(qrRes.body.data.checkInUrl).searchParams.get('token');

      // M1 completes liveness
      const ch = await request(app)
        .post('/api/face/challenge')
        .set('Authorization', `Bearer ${m1Token}`);
      const now = Date.now();
      await request(app)
        .post('/api/face/liveness')
        .set('Authorization', `Bearer ${m1Token}`)
        .send({
          sessionId: ch.body.data.sessionId,
          nonce: ch.body.data.nonce,
          frames: [
            { timestamp: now + 10, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.32, isBlinking: false },
            { timestamp: now + 100, yawDeg: -16, pitchDeg: 10, eyeAspectRatio: 0.14, isBlinking: true },
            { timestamp: now + 200, yawDeg: 18, pitchDeg: -4, eyeAspectRatio: 0.31, isBlinking: false },
            { timestamp: now + 300, yawDeg: 1, pitchDeg: 0, eyeAspectRatio: 0.32, isBlinking: false },
          ],
        });

      // M1 submits QR check-in -> auto-verified (present/late)
      const m1CheckIn = await request(app)
        .post('/api/v1/attendance/check-in')
        .field('token', rawToken)
        .field('identifier', 'SHU-18')
        .field('consentGiven', 'true')
        .field('livenessSessionId', ch.body.data.sessionId)
        .attach('selfie', blankPng, { filename: 'selfie.png', contentType: 'image/png' });
      expect(m1CheckIn.status).toBe(201);
      expect(['present', 'late']).toContain(m1CheckIn.body.data.attendance.status);
      expect(m1CheckIn.body.data.attendance.faceResult).toBe('VERIFIED');
      expect(m1CheckIn.body.data.attendance.livenessResult).toBe('PASSED');

      // M2 declines biometrics -> routed to pending_verification
      const m2CheckIn = await request(app)
        .post('/api/v1/attendance/check-in')
        .field('token', rawToken)
        .field('identifier', 'RAV-19')
        .field('consentGiven', 'true')
        .field('biometricDeclined', 'true')
        .attach('selfie', blankPng, { filename: 'selfie.png', contentType: 'image/png' });
      expect(m2CheckIn.status).toBe(201);
      expect(m2CheckIn.body.data.attendance.status).toBe('pending_verification');

      // Member blocked from Admin Face History
      const memberForbidden = await request(app)
        .get('/api/face/history')
        .set('Authorization', `Bearer ${m2Token}`);
      expect(memberForbidden.status).toBe(403);

      // Admin views Face Verification Dashboard & History
      const historyRes = await request(app)
        .get('/api/face/history')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(historyRes.status).toBe(200);
      expect(historyRes.body.data.stats.totalEnrolledMembers).toBe(1);
      expect(historyRes.body.data.stats.successfulVerifications).toBe(1);
      expect(historyRes.body.data.items.length).toBe(1);
      const logId = historyRes.body.data.items[0].id;

      // Admin manually reviews log
      const reviewRes = await request(app)
        .patch(`/api/face/history/${logId}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'approve', remarks: 'Confirmed visually' });
      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.data.log.reviewStatus).toBe('approved');
    } finally {
      faceSettings.matchThreshold = origThreshold;
      spy.mockRestore();
    }
  });
});
