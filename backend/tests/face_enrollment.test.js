const request = require('supertest');
const { PNG } = require('pngjs');
const app = require('../src/app');
const FaceProfile = require('../src/models/FaceProfile');
const ConsentRecord = require('../src/models/ConsentRecord');
const { encryptEmbedding, decryptEmbedding } = require('../src/services/biometricCryptoService');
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

async function setupMemberWithOrg() {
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
    .send({ name: 'Face Test Org', code: 'FTO-01', type: 'organization' });
  const org = orgRes.body.data.organization;

  const memReg = await request(app).post('/api/v1/auth/register').send({
    name: 'Shubham Zala',
    email: 'shubham@fto.org',
    mobile: '+919016203218',
    password: strongPass,
    organizationId: org.id,
  });

  return {
    adminToken,
    org,
    memberToken: memReg.body.data.accessToken,
    memberUser: memReg.body.data.user,
  };
}

describe('Sub-Phases 5C & 5D — Face Enrollment & AES-256-GCM Biometric Encryption', () => {
  it('encrypts and decrypts face embeddings with AES-256-GCM and rejects tampered ciphertext', () => {
    const vector = Array.from({ length: 128 }, (_, i) => Number((Math.sin(i) * 0.5).toFixed(5)));
    const encrypted = encryptEmbedding(vector);

    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();
    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.ciphertext).not.toContain(JSON.stringify(vector));
    expect(encrypted.ciphertext).not.toContain(String(vector[1]));

    const decrypted = decryptEmbedding(encrypted);
    expect(decrypted).toEqual(vector);

    expect(() =>
      decryptEmbedding({ ...encrypted, authTag: Buffer.alloc(16, 1).toString('base64') })
    ).toThrow();
  });

  it('requires authentication and rejects enrollment without consent or with blank images', async () => {
    const unauth = await request(app).get('/api/face/status');
    expect(unauth.status).toBe(401);

    const { memberToken } = await setupMemberWithOrg();

    const statusRes = await request(app)
      .get('/api/face/status')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.hasMemberProfile).toBe(true);
    expect(statusRes.body.data.memberId).toBe('SHU-18');
    expect(statusRes.body.data.enrollmentStatus).toBe('not_enrolled');

    const blankPng = createBlankPng(120, 120);

    // Missing consent -> 400
    const noConsent = await request(app)
      .post('/api/face/enroll')
      .set('Authorization', `Bearer ${memberToken}`)
      .field('consentGiven', 'false')
      .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.code).toBe('CONSENT_REQUIRED');

    // Too few samples -> 400
    const tooFew = await request(app)
      .post('/api/face/enroll')
      .set('Authorization', `Bearer ${memberToken}`)
      .field('consentGiven', 'true')
      .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' });
    expect(tooFew.status).toBe(400);
    expect(tooFew.body.code).toBe('INVALID_SAMPLE_COUNT');

    // 3 blank images -> real Human WASM engine rejects with NO_FACE_DETECTED
    const noFaceRes = await request(app)
      .post('/api/face/enroll')
      .set('Authorization', `Bearer ${memberToken}`)
      .field('consentGiven', 'true')
      .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' })
      .attach('samples', blankPng, { filename: 's2.png', contentType: 'image/png' })
      .attach('samples', blankPng, { filename: 's3.png', contentType: 'image/png' });
    expect(noFaceRes.status).toBe(400);
    expect(noFaceRes.body.code).toBe('NO_FACE_DETECTED');
  });

  it('enrolls encrypted templates, never exposes embeddings in API, and supports consent withdrawal deletion', async () => {
    const { memberToken } = await setupMemberWithOrg();
    const blankPng = createBlankPng(120, 120);

    const spy = jest
      .spyOn(faceRecognitionService, 'extractSingleFaceFeatures')
      .mockResolvedValue({
        status: 'OK',
        embedding: Array.from({ length: 128 }, (_, i) => i * 0.001),
        boxScore: 0.95,
      });

    try {
      const enrollRes = await request(app)
        .post('/api/face/enroll')
        .set('Authorization', `Bearer ${memberToken}`)
        .field('consentGiven', 'true')
        .attach('samples', blankPng, { filename: 's1.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's2.png', contentType: 'image/png' })
        .attach('samples', blankPng, { filename: 's3.png', contentType: 'image/png' });

      expect(enrollRes.status).toBe(201);
      expect(enrollRes.body.data.enrollmentStatus).toBe('enrolled');
      expect(enrollRes.body.data.sampleCount).toBe(3);
      expect(enrollRes.body.data.encryptedEmbeddings).toBeUndefined();

      // Verify MongoDB stores AES-256-GCM encrypted embeddings
      const stored = await FaceProfile.findOne().select('+encryptedEmbeddings');
      expect(stored.encryptedEmbeddings.length).toBe(3);
      expect(stored.encryptedEmbeddings[0].iv).toBeTruthy();

      // Delete biometric profile / withdraw consent
      const delRes = await request(app)
        .delete('/api/face/profile')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ reason: 'User requested deletion' });
      expect(delRes.status).toBe(200);
      expect(delRes.body.data.enrollmentStatus).toBe('deleted');

      const afterDelete = await FaceProfile.findOne().select('+encryptedEmbeddings');
      expect(afterDelete.encryptedEmbeddings.length).toBe(0);
      expect(afterDelete.consentGiven).toBe(false);

      const consents = await ConsentRecord.find({ consentType: 'face_biometric_enrollment' }).lean();
      expect(consents.length).toBe(2);
    } finally {
      spy.mockRestore();
    }
  });
});
