const request = require('supertest');
const ExcelJS = require('exceljs');
const app = require('../src/app');

const strongPass = 'SecurePass123!';

async function setupAdminAndOrg() {
  const boot = await request(app).post('/api/v1/auth/bootstrap').send({
    name: 'Super Admin',
    email: 'super@smartmeet.local',
    mobile: '9111111111',
    password: strongPass,
  });
  const token = boot.body.data.accessToken;

  const orgRes = await request(app)
    .post('/api/v1/organizations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: 'Greenwood Residents Society',
      code: 'GRS-01',
      type: 'society',
      email: 'info@grs.org',
    });

  return { token, org: orgRes.body.data.organization };
}

describe('SmartMeet Phase 2 — Organization, Member & Excel Import/Export', () => {
  it('creates, searches, and updates organizations while blocking duplicate codes', async () => {
    const { token, org } = await setupAdminAndOrg();
    expect(org.code).toBe('GRS-01');

    const dupOrg = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Duplicate Society',
        code: 'grs-01',
      });
    expect(dupOrg.status).toBe(409);

    const listRes = await request(app)
      .get('/api/v1/organizations?search=Greenwood')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items.length).toBe(1);

    const updateRes = await request(app)
      .patch(`/api/v1/organizations/${org.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Greenwood Society Updated' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.organization.name).toBe('Greenwood Society Updated');
  });

  it('adds, edits, paginates members and prevents duplicate Member IDs or mobile numbers', async () => {
    const { token, org } = await setupAdminAndOrg();

    const m1 = await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberId: 'MEM001',
        fullName: 'Rahul Sharma',
        email: 'rahul@example.com',
        mobile: '+919876543210',
        organizationId: org.id,
      });
    expect(m1.status).toBe(201);
    expect(m1.body.data.member.memberId).toBe('MEM001');

    // Duplicate mobile in same org
    const dupMobile = await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberId: 'MEM002',
        fullName: 'Another User',
        mobile: '+919876543210',
        organizationId: org.id,
      });
    expect(dupMobile.status).toBe(409);

    // Duplicate memberId in same org
    const dupId = await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberId: 'mem001',
        fullName: 'Another User',
        mobile: '+919876543211',
        organizationId: org.id,
      });
    expect(dupId.status).toBe(409);

    // Search & pagination
    const listRes = await request(app)
      .get(`/api/v1/members?organizationId=${org.id}&search=Rahul&page=1&limit=10`)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items.length).toBe(1);
    expect(listRes.body.meta.total).toBe(1);

    // Bulk status update
    const bulkRes = await request(app)
      .patch('/api/v1/members/bulk-status')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberIds: [m1.body.data.member.id],
        status: 'inactive',
        reason: 'Membership paused',
      });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.modifiedCount).toBe(1);
  });

  it('imports members from Excel with duplicate detection and exports Excel/CSV', async () => {
    const { token, org } = await setupAdminAndOrg();

    // Pre-create MEM100
    await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberId: 'MEM100',
        fullName: 'Existing Member',
        mobile: '9999900100',
        organizationId: org.id,
      });

    // Build an .xlsx workbook buffer
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Import');
    ws.addRow(['Member ID', 'Full Name', 'Email', 'Mobile', 'Status']);
    ws.addRow(['MEM100', 'Duplicate Existing', 'dup@test.com', '9999900101', 'active']); // dup ID in DB
    ws.addRow(['MEM101', 'Priya Nair', 'priya@test.com', '9999900101', 'active']); // valid
    ws.addRow(['MEM102', 'Duplicate Mobile In File', 'x@test.com', '9999900101', 'active']); // dup mobile in file
    ws.addRow(['MEM103', 'Bad Mobile', 'bad@test.com', '123', 'active']); // validation error
    const xlsxBuffer = Buffer.from(await wb.xlsx.writeBuffer());

    const importRes = await request(app)
      .post('/api/v1/members/import')
      .set('Authorization', `Bearer ${token}`)
      .field('organizationId', org.id)
      .attach('file', xlsxBuffer, 'members.xlsx');

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.insertedCount).toBe(1);
    expect(importRes.body.data.skippedDuplicateCount).toBe(2);
    expect(importRes.body.data.validationErrorCount).toBe(1);

    const exportXlsx = await request(app)
      .get(`/api/v1/members/export?organizationId=${org.id}&format=xlsx`)
      .set('Authorization', `Bearer ${token}`);
    expect(exportXlsx.status).toBe(200);
    expect(exportXlsx.headers['content-type']).toContain('spreadsheetml.sheet');

    const exportCsv = await request(app)
      .get(`/api/v1/members/export?organizationId=${org.id}&format=csv`)
      .set('Authorization', `Bearer ${token}`);
    expect(exportCsv.status).toBe(200);
    expect(exportCsv.headers['content-type']).toContain('text/csv');
    expect(exportCsv.text).toContain('Priya Nair');
  });

  it('adds and lists temporary guest attendees separately from members', async () => {
    const { token, org } = await setupAdminAndOrg();

    const guestRes = await request(app)
      .post('/api/v1/members/guests')
      .set('Authorization', `Bearer ${token}`)
      .send({
        organizationId: org.id,
        fullName: 'Dr. Guest Speaker',
        mobile: '9888877777',
        purpose: 'Keynote address',
      });
    expect(guestRes.status).toBe(201);

    const membersRes = await request(app)
      .get(`/api/v1/members?organizationId=${org.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(membersRes.body.meta.total).toBe(0);

    const guestsList = await request(app)
      .get(`/api/v1/members/guests?organizationId=${org.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(guestsList.status).toBe(200);
    expect(guestsList.body.data.items.length).toBe(1);
  });

  it('auto-generates Member IDs as FIRST3LETTERS-LAST2DIGITS (e.g. SHU-18)', async () => {
    const { token, org } = await setupAdminAndOrg();

    const m1 = await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Shubham Zala',
        mobile: '+919016203218',
        organizationId: org.id,
      });
    expect(m1.status).toBe(201);
    expect(m1.body.data.member.memberId).toBe('SHU-18');

    const m2 = await request(app)
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Shubham Patel',
        mobile: '+919888888818',
        organizationId: org.id,
      });
    expect(m2.status).toBe(201);
    expect(m2.body.data.member.memberId).toBe('SHU-18-2');
  });
});
