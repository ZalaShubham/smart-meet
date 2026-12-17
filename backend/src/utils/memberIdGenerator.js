const Member = require('../models/Member');

function buildBaseMemberId(fullName, mobile) {
  const lettersOnly = String(fullName || '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  const prefix = (lettersOnly.slice(0, 3) || 'MEM').padEnd(3, 'X');

  const digitsOnly = String(mobile || '').replace(/[^0-9]/g, '');
  const suffix = (digitsOnly.slice(-2) || '00').padStart(2, '0');

  return `${prefix}-${suffix}`;
}

async function generateUniqueMemberId(fullName, mobile, organizationId) {
  const base = buildBaseMemberId(fullName, mobile);

  const existingBase = await Member.findOne({ organizationId, memberId: base })
    .select('_id')
    .lean();
  if (!existingBase) {
    return base;
  }

  let counter = 2;
  while (counter < 1000) {
    const candidate = `${base}-${counter}`;
    const exists = await Member.findOne({ organizationId, memberId: candidate })
      .select('_id')
      .lean();
    if (!exists) {
      return candidate;
    }
    counter += 1;
  }

  return `${base}-${Date.now().toString().slice(-4)}`;
}

module.exports = {
  buildBaseMemberId,
  generateUniqueMemberId,
};
