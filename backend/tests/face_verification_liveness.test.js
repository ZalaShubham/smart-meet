const request = require('supertest');
const { PNG } = require('pngjs');
const app = require('../src/app');
const LivenessChallenge = require('../src/models/LivenessChallenge');
const FaceVerificationLog = require('../src/models/FaceVerificationLog');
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

async function setupEnrolledMember() {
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
    .send({ name: 'Verify Org', code: 'VER-01', type: 'organization' });
  const org = orgRes.body.data.organization;

  const memReg = await request(app).post('/api/v1/auth/register').send({
    name: 'Shubham Zala',
    email: 'shubham@verify.org',
    mobile: '+919016203218',
    password: strongPass,
    organizationId: org.id,
  });

  return { adminToken, org, memberToken: memReg.body.data.accessToken };
}

function buildPassingTelemetry(challenges) {
  const now = Date.now();
  const frames = [
    { timestamp: now + 10, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.32, isBlinking: false },
    { timestamp: now + 100, yawDeg: -16, pitchDeg: 10, eyeAspectRatio: 0.14, isBlinking: true },
    { timestamp: now + 200, yawDeg: 18, pitchDeg: -4, eyeAspectRatio: 0.31, isBlinking: false },
    { timestamp: now + 300, yawDeg: 2, pitchDeg: 0, eyeAspectRatio: 0.32, isBlinking: false },
  ];
  return frames;
}

describe('Sub-Phases 5E & 5F — 1:1 Face Verification & Challenge-Response Liveness', () => {
  it('returns ENROLLMENT_REQUIRED when un-enrolled member attempts /api/face/verify', async () => {
    const { memberToken } = await setupEnrolledMember();
    const blankPng = createBlankPng();

    const res = await request(app)
      .post('/api/face/verify')
      .set('Authorization', `Bearer ${memberToken}`)
      .attach('image', blankPng, { filename: 'face.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.data.faceResult).toBe('ENROLLMENT_REQUIRED');
  });

  it('creates randomized liveness challenge, validates movement, blocks replay & expired challenges', async () => {
    const { memberToken } = await setupEnrolledMember();

    const chRes = await request(app)
      .post('/api/face/challenge')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(chRes.status).toBe(201);
    const { sessionId, nonce, challenges } = chRes.body.data;
    expect(challenges.length).toBe(3);
    expect(challenges[2]).toBe('center');

    // Static frames without movement -> FAILED
    const now = Date.now();
    const staticFrames = [
      { timestamp: now + 10, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.3, isBlinking: false },
      { timestamp: now + 100, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.3, isBlinking: false },
      { timestamp: now + 200, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.3, isBlinking: false },
      { timestamp: now + 300, yawDeg: 0, pitchDeg: 0, eyeAspectRatio: 0.3, isBlinking: false },
    ];
    const failRes = await request(app)
      .post('/api/face/liveness')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ sessionId, nonce, frames: staticFrames });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.livenessResult).toBe('FAILED');

    // Valid movement telemetry -> PASSED
    const passRes = await request(app)
      .post('/api/face/liveness')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ sessionId, nonce, frames: buildPassingTelemetry(challenges) });
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.livenessResult).toBe('PASSED');

    // Replay same challenge -> 409 CHALLENGE_REPLAYED
    const replayRes = await request(app)
      .post('/api/face/liveness')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ sessionId, nonce, frames: buildPassingTelemetry(challenges) });
    expect(replayRes.status).toBe(409);
    expect(replayRes.body.code).toBe('CHALLENGE_REPLAYED');

    // Expired challenge -> 400 CHALLENGE_EXPIRED
    const ch2 = await request(app)
      .post('/api/face/challenge')
      .set('Authorization', `Bearer ${memberToken}`);
    await LivenessChallenge.updateOne(
      { sessionId: ch2.body.data.sessionId },
      { $set: { expiresAt: new Date(Date.now() - 5000) } }
    );
    const expRes = await request(app)
      .post('/api/face/liveness')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        sessionId: ch2.body.data.sessionId,
        nonce: ch2.body.data.nonce,
        frames: buildPassingTelemetry(ch2.body.data.challenges),
      });
    expect(expRes.status).toBe(400);
    expect(expRes.body.code).toBe('CHALLENGE_EXPIRED');
  });

  it('performs 1:1 matching (VERIFIED, NO_MATCH, and MANUAL_REVIEW when uncalibrated)', async () => {
    const { memberToken } = await setupEnrolledMember();
    const blankPng = createBlankPng();

    const personA = Array.from({ length: 128 }, (_, i) => Math.cos(i * 0.1));
    const personB = Array.from({ length: 128 }, (_, i) => Math.sin(i * 0.5) * -1);

    const spy = jest.spyOn(faceRecognitionService, 'extractSingleFaceFeatures');
    const origThreshold = faceSettings.matchThreshold;

    try {
      // Enroll Person A
      spy.mockResolvedValue({ status: 'OK', embedding: personA, boxScore: 0.96 });
      const enrollRes = await request(app)
        .post('/api/face/enroll')
        .set('Authorization', `Bearer ${memberToken}`)
        .field('consentGiven', 'true')
        .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's2.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's3.png', contentType: 'image/png' });
      expect(enrollRes.status).toBe(201);

      // Complete liveness challenge
      const ch = await request(app)
        .post('/api/face/challenge')
        .set('Authorization', `Bearer ${memberToken}`);
      await request(app)
        .post('/api/face/liveness')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          sessionId: ch.body.data.sessionId,
          nonce: ch.body.data.nonce,
          frames: buildPassingTelemetry(ch.body.data.challenges),
        });

      // 1. Uncalibrated threshold (null) -> MANUAL_REVIEW
      faceSettings.matchThreshold = null;
      const uncalRes = await request(app)
        .post('/api/face/verify')
        .set('Authorization', `Bearer ${memberToken}`)
        .field('livenessSessionId', ch.body.data.sessionId)
        .attach('image', blankPng, { filename: 'v1.png', contentType: 'image/png' });
      expect(uncalRes.status).toBe(200);
      expect(uncalRes.body.data.faceResult).toBe('MANUAL_REVIEW');
      expect(uncalRes.body.data.livenessResult).toBe('PASSED');

      // 2. Same person with threshold 0.65 -> VERIFIED
      faceSettings.matchThreshold = 0.65;
      const matchRes = await request(app)
        .post('/api/face/verify')
        .set('Authorization', `Bearer ${memberToken}`)
        .field('livenessSessionId', ch.body.data.sessionId)
        .attach('image', blankPng, { filename: 'v2.png', contentType: 'image/png' });
      expect(matchRes.status).toBe(200);
      expect(matchRes.body.data.faceResult).toBe('VERIFIED');
      expect(matchRes.body.data.reviewStatus).toBe('auto_approved');

      // 3. Different person -> NO_MATCH
      spy.mockResolvedValue({ status: 'OK', embedding: personB, boxScore: 0.94 });
      const noMatchRes = await request(app)
        .post('/api/face/verify')
        .set('Authorization', `Bearer ${memberToken}`)
        .field('livenessSessionId', ch.body.data.sessionId)
        .attach('image', blankPng, { filename: 'v3.png', contentType: 'image/png' });
      expect(noMatchRes.status).toBe(200);
      expect(noMatchRes.body.data.faceResult).toBe('NO_MATCH');

      const logs = await FaceVerificationLog.find().lean();
      expect(logs.length).toBe(3);
    } finally {
      faceSettings.matchThreshold = origThreshold;
      spy.mockRestore();
    }
  });
});
