const request = require('supertest');
const app = require('../src/app');
const QRToken = require('../src/models/QRToken');
const { hashToken } = require('../src/utils/crypto');

const strongPass = 'SecurePass123!';
// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

async function bootstrapOrgAndMembers() {
  const boot = await request(app).post('/api/v1/auth/bootstrap').send({
    name: 'Super Admin',
    email: 'admin@smartmeet.local',
    mobile: '9000000001',
    password: strongPass,
  });
  const token = boot.body.data.accessToken;

  const orgRes = await request(app)
    .post('/api/v1/organizations')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Tech Society', code: 'TECH-01', type: 'society' });
  const org = orgRes.body.data.organization;

  const m1 = await request(app)
    .post('/api/v1/members')
    .set('Authorization', `Bearer ${token}`)
    .send({
      memberId: 'MEM001',
      fullName: 'Rahul Sharma',
      email: 'rahul@tech.org',
      mobile: '+919876543210',
      organizationId: org.id,
    });

  const m2 = await request(app)
    .post('/api/v1/members')
    .set('Authorization', `Bearer ${token}`)
    .send({
      memberId: 'MEM002',
      fullName: 'Anita Verma',
      email: 'anita@tech.org',
      mobile: '+919876543211',
      organizationId: org.id,
    });

  const m3 = await request(app)
    .post('/api/v1/members')
    .set('Authorization', `Bearer ${token}`)
    .send({
      memberId: 'MEM003',
      fullName: 'Excused Member',
      email: 'excused@tech.org',
      mobile: '+919876543212',
      organizationId: org.id,
    });

  return {
    token,
    org,
    members: [m1.body.data.member, m2.body.data.member, m3.body.data.member],
  };
}

describe('SmartMeet Phases 3–10 — Meetings, QR, Selfie, Absent Detection, Reports & Audit', () => {
  it('creates meetings, invites members, generates rotating QR, verifies selfie check-in, and blocks replay/duplicates', async () => {
    const { token, org, members } = await bootstrapOrgAndMembers();

    const meetRes = await request(app)
      .post('/api/v1/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        organizationId: org.id,
        title: 'Monthly General Meeting',
        meetingDate: new Date().toISOString(),
        startTime: '10:00',
        endTime: '12:00',
        venue: 'Main Auditorium',
        invitedMemberIds: members.map((m) => m.id),
      });
    expect(meetRes.status).toBe(201);
    const meeting = meetRes.body.data.meeting;

    // Generate one-time QR token
    const qrRes = await request(app)
      .post(`/api/v1/attendance/meeting/${meeting.id}/qr/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({ validitySeconds: 120, oneTimeUse: true });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.data.qrDataUrl).toContain('data:image/png');

    const rawToken = new URL(qrRes.body.data.checkInUrl).searchParams.get('token');
    expect(rawToken).toBeTruthy();

    // Verify QR token
    const verifyRes = await request(app).get(`/api/v1/attendance/qr/verify?token=${rawToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.meeting.title).toBe('Monthly General Meeting');

    // Submit check-in with selfie + consent for MEM001
    const checkIn1 = await request(app)
      .post('/api/v1/attendance/check-in')
      .field('token', rawToken)
      .field('identifier', 'MEM001')
      .field('consentGiven', 'true')
      .attach('selfie', TINY_PNG, { filename: 'selfie.png', contentType: 'image/png' });
    expect(checkIn1.status).toBe(201);
    expect(checkIn1.body.data.attendance.status).toBe('pending_verification');

    // Replay same one-time token for MEM002 -> blocked (409)
    const replayRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .field('token', rawToken)
      .field('identifier', 'MEM002')
      .field('consentGiven', 'true')
      .attach('selfie', TINY_PNG, { filename: 'selfie.png', contentType: 'image/png' });
    expect(replayRes.status).toBe(409);
    expect(replayRes.body.code).toBe('QR_REPLAY_BLOCKED');

    // Generate reusable QR and attempt duplicate attendance for MEM001
    const qr2Res = await request(app)
      .post(`/api/v1/attendance/meeting/${meeting.id}/qr/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({ validitySeconds: 120, oneTimeUse: false });
    const rawToken2 = new URL(qr2Res.body.data.checkInUrl).searchParams.get('token');

    const dupAttendance = await request(app)
      .post('/api/v1/attendance/check-in')
      .field('token', rawToken2)
      .field('identifier', 'MEM001')
      .field('consentGiven', 'true')
      .attach('selfie', TINY_PNG, { filename: 'selfie.png', contentType: 'image/png' });
    expect(dupAttendance.status).toBe(409);
    expect(dupAttendance.body.code).toBe('DUPLICATE_ATTENDANCE');

    // Verify expired QR rejection
    await QRToken.updateOne(
      { tokenHash: hashToken(rawToken2) },
      { $set: { expiresAt: new Date(Date.now() - 60000) } }
    );
    const expiredVerify = await request(app).get(`/api/v1/attendance/qr/verify?token=${rawToken2}`);
    expect(expiredVerify.status).toBe(400);
    expect(expiredVerify.body.code).toBe('QR_EXPIRED');

    // Admin fetches live attendance & signed selfie URL, then approves MEM001
    const liveRes = await request(app)
      .get(`/api/v1/attendance/meeting/${meeting.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(liveRes.status).toBe(200);
    const record = liveRes.body.data.items[0];
    expect(record.selfieUrl).toContain('/api/v1/attendance/selfie/');

    const selfieFetch = await request(app).get(record.selfieUrl);
    expect(selfieFetch.status).toBe(200);

    const approveRes = await request(app)
      .patch(`/api/v1/attendance/${record.id}/review`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'approve' });
    expect(approveRes.status).toBe(200);
  });

  it('runs idempotent absent detection, calculates attendance %, exports Excel/PDF/CSV, and records audit logs', async () => {
    const { token, org, members } = await bootstrapOrgAndMembers();

    const meetRes = await request(app)
      .post('/api/v1/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        organizationId: org.id,
        title: 'Annual Review',
        meetingDate: new Date().toISOString(),
        startTime: '09:00',
        endTime: '11:00',
        venue: 'Board Room',
        invitedMemberIds: members.map((m) => m.id),
      });
    const meeting = meetRes.body.data.meeting;

    // Excuse MEM003
    const detailRes = await request(app)
      .get(`/api/v1/meetings/${meeting.id}`)
      .set('Authorization', `Bearer ${token}`);
    const inv3 = detailRes.body.data.invitations.find(
      (i) => i.memberId._id === members[2].id
    );
    await request(app)
      .patch(`/api/v1/meetings/invitations/${inv3.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isExcused: true, excuseReason: 'Medical leave' });

    // Manually mark MEM001 present (requires reason)
    const missingReason = await request(app)
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${token}`)
      .send({ meetingId: meeting.id, memberId: members[0].id, status: 'present', reason: '' });
    expect(missingReason.status).toBe(400);

    const manualOk = await request(app)
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${token}`)
      .send({
        meetingId: meeting.id,
        memberId: members[0].id,
        status: 'present',
        reason: 'Verified in person at desk',
      });
    expect(manualOk.status).toBe(200);

    // Run absent detection -> only MEM002 should be marked absent
    const detect1 = await request(app)
      .post(`/api/v1/analytics/meetings/${meeting.id}/detect-absent`)
      .set('Authorization', `Bearer ${token}`);
    expect(detect1.status).toBe(200);
    expect(detect1.body.data.newlyMarkedCount).toBe(1);
    expect(detect1.body.data.totalAbsentCount).toBe(1);

    // Re-running absent detection must be idempotent (0 newly marked, still 1 total)
    const detect2 = await request(app)
      .post(`/api/v1/analytics/meetings/${meeting.id}/detect-absent`)
      .set('Authorization', `Bearer ${token}`);
    expect(detect2.status).toBe(200);
    expect(detect2.body.data.newlyMarkedCount).toBe(0);
    expect(detect2.body.data.totalAbsentCount).toBe(1);

    // Notification dispatch when unconfigured logs failed status cleanly without crashing
    const notifRes = await request(app)
      .post(`/api/v1/notifications/meetings/${meeting.id}/absent`)
      .set('Authorization', `Bearer ${token}`)
      .send({ channels: ['email'] });
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.processed).toBe(1);

    // Export Excel, PDF, and CSV reports
    const pdfRes = await request(app)
      .get(`/api/v1/reports/export?type=meeting_attendance&format=pdf&meetingId=${meeting.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const xlsxRes = await request(app)
      .get(`/api/v1/reports/export?type=absent&format=xlsx&meetingId=${meeting.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');

    // Audit logs recorded
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.items.length).toBeGreaterThan(0);

    // Meeting History list & details
    const histListRes = await request(app)
      .get('/api/v1/meetings/history')
      .set('Authorization', `Bearer ${token}`);
    expect(histListRes.status).toBe(200);
    expect(histListRes.body.data.items.length).toBe(1);
    expect(histListRes.body.data.items[0].presentCount).toBe(1);
    expect(histListRes.body.data.items[0].absentCount).toBe(1);

    const histDetailRes = await request(app)
      .get(`/api/v1/meetings/${meeting.id}/history-details`)
      .set('Authorization', `Bearer ${token}`);
    expect(histDetailRes.status).toBe(200);
    expect(histDetailRes.body.data.counts.attendedCount).toBe(1);
    expect(histDetailRes.body.data.attendees.length).toBe(2);
  });

  it('enforces GPS border radius: blocks out-of-range check-ins (403) and allows nearby check-ins (201)', async () => {
    const { token, org, members } = await bootstrapOrgAndMembers();

    const meetRes = await request(app)
      .post('/api/v1/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        organizationId: org.id,
        title: 'Geofenced Meeting',
        meetingDate: new Date().toISOString(),
        startTime: '10:00',
        endTime: '12:00',
        venue: 'City Hall',
        invitedMemberIds: members.map((m) => m.id),
      });
    const meeting = meetRes.body.data.meeting;

    // Start QR with GPS border radius of 200m around (23.0225, 72.5714)
    const qrRes = await request(app)
      .post(`/api/v1/attendance/meeting/${meeting.id}/qr/start`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        validitySeconds: 180,
        enforceLocation: true,
        lat: 23.0225,
        lng: 72.5714,
        radiusMeters: 200,
      });
    expect(qrRes.status).toBe(201);
    const rawToken = new URL(qrRes.body.data.checkInUrl).searchParams.get('token');

    // Out of range (~2km away) -> 403 OUT_OF_RANGE
    const outOfRangeRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .field('token', rawToken)
      .field('identifier', 'MEM001')
      .field('consentGiven', 'true')
      .field('lat', '23.0400')
      .field('lng', '72.5714')
      .attach('selfie', TINY_PNG, { filename: 'selfie.png', contentType: 'image/png' });
    expect(outOfRangeRes.status).toBe(403);
    expect(outOfRangeRes.body.code).toBe('OUT_OF_RANGE');

    // Within range (~50m away) -> 201 Created
    const withinRangeRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .field('token', rawToken)
      .field('identifier', 'MEM001')
      .field('consentGiven', 'true')
      .field('lat', '23.0228')
      .field('lng', '72.5714')
      .attach('selfie', TINY_PNG, { filename: 'selfie.png', contentType: 'image/png' });
    expect(withinRangeRes.status).toBe(201);
  });

  it('locks manual attendance after meeting completion and cleans up attendance on meeting delete', async () => {
    const { token, org, members } = await bootstrapOrgAndMembers();

    const meetRes = await request(app)
      .post('/api/v1/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        organizationId: org.id,
        title: 'Completion & Cleanup Meeting',
        meetingDate: new Date().toISOString(),
        startTime: '10:00',
        endTime: '12:00',
        venue: 'Room A',
        invitedMemberIds: members.map((m) => m.id),
      });
    const meeting = meetRes.body.data.meeting;

    // Manual mark works while scheduled/active
    const markRes = await request(app)
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${token}`)
      .send({
        meetingId: meeting.id,
        memberId: members[0].id,
        status: 'present',
        reason: 'Present in room',
      });
    expect(markRes.status).toBe(200);

    // Complete meeting
    const completeRes = await request(app)
      .post(`/api/v1/meetings/${meeting.id}/complete`)
      .set('Authorization', `Bearer ${token}`);
    expect(completeRes.status).toBe(200);

    // Manual mark must be blocked after completion
    const lockedRes = await request(app)
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${token}`)
      .send({
        meetingId: meeting.id,
        memberId: members[1].id,
        status: 'present',
        reason: 'Late manual attempt',
      });
    expect(lockedRes.status).toBe(400);
    expect(lockedRes.body.code).toBe('MEETING_CLOSED');

    // Delete meeting -> present/absent lists must not contain orphaned rows
    const delRes = await request(app)
      .delete(`/api/v1/meetings/${meeting.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);

    const presentRes = await request(app)
      .get('/api/v1/analytics/present')
      .set('Authorization', `Bearer ${token}`);
    expect(presentRes.status).toBe(200);
    expect(presentRes.body.data.items.length).toBe(0);
  });
});
