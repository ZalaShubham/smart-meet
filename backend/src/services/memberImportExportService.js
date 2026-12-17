const path = require('path');
const { Readable } = require('stream');
const ExcelJS = require('exceljs');
const Member = require('../models/Member');
const { mobileRegex } = require('../validators/authValidators');
const AppError = require('../utils/AppError');

function normalizeHeader(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES = {
  memberid: 'memberId',
  id: 'memberId',
  code: 'memberId',
  fullname: 'fullName',
  name: 'fullName',
  email: 'email',
  emailaddress: 'email',
  mobile: 'mobile',
  mobilenumber: 'mobile',
  phone: 'mobile',
  phonenumber: 'mobile',
  status: 'status',
  notes: 'notes',
};

function cellToString(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value.text) return String(value.text).trim();
    if (value.result !== undefined) return String(value.result).trim();
  }
  return String(value).trim();
}

async function parseSpreadsheetRows(buffer, originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  const workbook = new ExcelJS.Workbook();

  if (ext === '.csv') {
    const stream = Readable.from(buffer);
    await workbook.csv.read(stream);
  } else {
    await workbook.xlsx.load(buffer);
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount < 2) {
    throw new AppError(
      'Uploaded file is empty or missing data rows',
      400,
      'EMPTY_IMPORT_FILE'
    );
  }

  const headerRow = worksheet.getRow(1);
  const columnMap = {};
  headerRow.eachCell((cell, colNumber) => {
    const key = HEADER_ALIASES[normalizeHeader(cellToString(cell.value))];
    if (key) {
      columnMap[colNumber] = key;
    }
  });

  if (!Object.values(columnMap).includes('memberId') || !Object.values(columnMap).includes('fullName') || !Object.values(columnMap).includes('mobile')) {
    throw new AppError(
      'Missing required columns. File must include Member ID, Full Name, and Mobile headers.',
      400,
      'MISSING_REQUIRED_COLUMNS'
    );
  }

  const rows = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const record = { rowNumber };
    let hasValue = false;

    Object.entries(columnMap).forEach(([colIdx, fieldName]) => {
      const val = cellToString(row.getCell(Number(colIdx)).value);
      if (val) hasValue = true;
      record[fieldName] = val;
    });

    if (hasValue) {
      rows.push(record);
    }
  }

  return rows;
}

async function importMembersFromBuffer({ buffer, originalName, organizationId, actorId }) {
  const parsedRows = await parseSpreadsheetRows(buffer, originalName);
  if (parsedRows.length === 0) {
    throw new AppError('No valid rows found in uploaded file', 400, 'EMPTY_IMPORT_FILE');
  }

  const existingMembers = await Member.find({ organizationId })
    .select('memberId mobile')
    .lean();

  const existingIds = new Set(existingMembers.map((m) => m.memberId.toUpperCase()));
  const existingMobiles = new Set(existingMembers.map((m) => m.mobile));

  const seenIdsInFile = new Set();
  const seenMobilesInFile = new Set();

  const toInsert = [];
  const skippedDuplicates = [];
  const validationErrors = [];

  for (const row of parsedRows) {
    const memberId = (row.memberId || '').toUpperCase();
    const fullName = row.fullName || '';
    const mobile = (row.mobile || '').replace(/\s+/g, '');
    const email = (row.email || '').toLowerCase();
    const rawStatus = (row.status || 'active').toLowerCase();
    const status = ['active', 'inactive', 'suspended'].includes(rawStatus)
      ? rawStatus
      : 'active';

    if (!memberId || memberId.length < 2) {
      validationErrors.push({ row: row.rowNumber, reason: 'Invalid or missing Member ID' });
      continue;
    }
    if (!fullName || fullName.length < 2) {
      validationErrors.push({ row: row.rowNumber, reason: 'Invalid or missing Full Name' });
      continue;
    }
    if (!mobileRegex.test(mobile)) {
      validationErrors.push({
        row: row.rowNumber,
        memberId,
        reason: 'Mobile number must be 10–15 digits (optional + prefix)',
      });
      continue;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      validationErrors.push({ row: row.rowNumber, memberId, reason: 'Invalid email format' });
      continue;
    }

    if (existingIds.has(memberId) || seenIdsInFile.has(memberId)) {
      skippedDuplicates.push({
        row: row.rowNumber,
        memberId,
        mobile,
        reason: existingIds.has(memberId)
          ? 'Duplicate Member ID already in organization'
          : 'Duplicate Member ID within uploaded file',
      });
      continue;
    }

    if (existingMobiles.has(mobile) || seenMobilesInFile.has(mobile)) {
      skippedDuplicates.push({
        row: row.rowNumber,
        memberId,
        mobile,
        reason: existingMobiles.has(mobile)
          ? 'Duplicate mobile number already in organization'
          : 'Duplicate mobile number within uploaded file',
      });
      continue;
    }

    seenIdsInFile.add(memberId);
    seenMobilesInFile.add(mobile);

    toInsert.push({
      memberId,
      fullName,
      email,
      mobile,
      organizationId,
      status,
      notes: row.notes || '',
      registrationDate: new Date(),
      createdBy: actorId,
    });
  }

  let insertedCount = 0;
  if (toInsert.length > 0) {
    const inserted = await Member.insertMany(toInsert, { ordered: false });
    insertedCount = inserted.length;
  }

  return {
    totalRows: parsedRows.length,
    insertedCount,
    skippedDuplicateCount: skippedDuplicates.length,
    validationErrorCount: validationErrors.length,
    skippedDuplicates: skippedDuplicates.slice(0, 50),
    validationErrors: validationErrors.slice(0, 50),
  };
}

async function generateMembersExportBuffer({ filter, format = 'xlsx' }) {
  const members = await Member.find(filter)
    .populate('organizationId', 'name code')
    .sort({ createdAt: -1 })
    .lean();

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Members');

  sheet.columns = [
    { header: 'Member ID', key: 'memberId', width: 18 },
    { header: 'Full Name', key: 'fullName', width: 28 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Mobile', key: 'mobile', width: 18 },
    { header: 'Organization', key: 'organization', width: 26 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Registration Date', key: 'registrationDate', width: 20 },
  ];

  sheet.getRow(1).font = { bold: true };

  members.forEach((m) => {
    sheet.addRow({
      memberId: m.memberId,
      fullName: m.fullName,
      email: m.email || '',
      mobile: m.mobile,
      organization: m.organizationId?.name || '',
      status: m.status,
      registrationDate: m.registrationDate
        ? new Date(m.registrationDate).toISOString().split('T')[0]
        : '',
    });
  });

  if (format === 'csv') {
    const buffer = await workbook.csv.writeBuffer();
    return {
      buffer: Buffer.from(buffer),
      contentType: 'text/csv; charset=utf-8',
      filename: 'smartmeet-members.csv',
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: 'smartmeet-members.xlsx',
  };
}

async function generateImportTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Members Template');

  sheet.columns = [
    { header: 'Member ID', key: 'memberId', width: 18 },
    { header: 'Full Name', key: 'fullName', width: 26 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Mobile', key: 'mobile', width: 18 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Notes', key: 'notes', width: 24 },
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.addRow({
    memberId: 'MEM001',
    fullName: 'Rahul Sharma',
    email: 'rahul@example.com',
    mobile: '+919876543210',
    status: 'active',
    notes: 'Committee Member',
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

module.exports = {
  importMembersFromBuffer,
  generateMembersExportBuffer,
  generateImportTemplateBuffer,
};
