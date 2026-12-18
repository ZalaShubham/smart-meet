const Attendance = require('../models/Attendance');
const MemberAttendanceSummary = require('../models/MemberAttendanceSummary');
const Meeting = require('../models/Meeting');
const asyncHandler = require('../utils/asyncHandler');
const { recordAudit } = require('../services/auditService');
const { buildSpreadsheetReport, buildPdfReport } = require('../services/reportService');

const exportReport = asyncHandler(async (req, res) => {
  const {
    type = 'meeting_attendance', // meeting_attendance | absent | repeat_absentees | organization_summary
    format = 'xlsx', // xlsx | csv | pdf
    meetingId = 'all',
    organizationId = 'all',
  } = req.query;

  const scopedOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;

  let title = 'SmartMeet Report';
  let subtitle = '';
  let columns = [];
  let rows = [];

  if (type === 'repeat_absentees') {
    title = 'Repeat Absentee Report';
    const filter = { isRepeatAbsentee: true };
    if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;
    const items = await MemberAttendanceSummary.find(filter)
      .populate('memberId', 'memberId fullName mobile email')
      .populate('organizationId', 'name')
      .lean();

    columns = [
      { header: 'Member ID', key: 'memberId', width: 16 },
      { header: 'Full Name', key: 'fullName', width: 24 },
      { header: 'Mobile', key: 'mobile', width: 16 },
      { header: 'Organization', key: 'organization', width: 22 },
      { header: 'Attendance %', key: 'percentage', width: 14 },
      { header: 'Consecutive Absences', key: 'consecutive', width: 20 },
      { header: 'Reasons', key: 'reasons', width: 32 },
    ];
    rows = items
      .filter((s) => s.memberId)
      .map((s) => ({
        memberId: s.memberId?.memberId || '',
        fullName: s.memberId?.fullName || '',
        mobile: s.memberId?.mobile || '',
        organization: s.organizationId?.name || '',
        percentage: `${s.attendancePercentage}%`,
        consecutive: s.consecutiveAbsences,
        reasons: (s.repeatAbsenteeReasons || []).join('; '),
      }));
  } else if (type === 'organization_summary') {
    title = 'Overall Organization Attendance Summary';
    const filter = {};
    if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;
    const items = await MemberAttendanceSummary.find(filter)
      .populate('memberId', 'memberId fullName mobile')
      .populate('organizationId', 'name')
      .lean();

    columns = [
      { header: 'Member ID', key: 'memberId', width: 16 },
      { header: 'Full Name', key: 'fullName', width: 24 },
      { header: 'Organization', key: 'organization', width: 22 },
      { header: 'Eligible Meetings', key: 'eligible', width: 18 },
      { header: 'Attended', key: 'attended', width: 12 },
      { header: 'Absences', key: 'absences', width: 12 },
      { header: 'Attendance %', key: 'percentage', width: 14 },
      { header: 'Category', key: 'category', width: 18 },
    ];
    rows = items
      .filter((s) => s.memberId)
      .map((s) => ({
        memberId: s.memberId?.memberId || '',
        fullName: s.memberId?.fullName || '',
        organization: s.organizationId?.name || '',
        eligible: s.eligibleMeetingsInvited,
        attended: s.totalAttended,
        absences: s.totalAbsences,
        percentage: `${s.attendancePercentage}%`,
        category: s.category,
      }));
  } else {
    const isAbsentOnly = type === 'absent';
    title = isAbsentOnly ? 'Absent Members Report' : 'Meeting Attendance Report';

    const filter = {};
    if (isAbsentOnly) filter.status = 'absent';
    if (meetingId !== 'all') {
      filter.meetingId = meetingId;
      const m = await Meeting.findById(meetingId).lean();
      if (m) subtitle = `Meeting: ${m.title} (${new Date(m.meetingDate).toLocaleDateString('en-IN')})`;
    }
    if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;

    const items = await Attendance.find(filter)
      .populate('memberId', 'memberId fullName mobile')
      .populate('meetingId', 'title meetingDate')
      .sort({ createdAt: -1 })
      .limit(2000)
      .lean();

    columns = [
      { header: 'Meeting', key: 'meeting', width: 26 },
      { header: 'Member ID', key: 'memberId', width: 16 },
      { header: 'Name', key: 'name', width: 24 },
      { header: 'Mobile', key: 'mobile', width: 16 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Method', key: 'method', width: 18 },
      { header: 'Check-In Time', key: 'checkInTime', width: 22 },
    ];
    rows = items
      .filter((a) => a.meetingId && (a.memberId || a.attendeeType === 'guest'))
      .map((a) => ({
        meeting: a.meetingId?.title || '',
        memberId: a.memberId?.memberId || (a.attendeeType === 'guest' ? 'GUEST' : ''),
        name: a.memberId?.fullName || a.guestName || '',
        mobile: a.memberId?.mobile || a.guestMobile || '',
        status: a.status,
        method: a.verificationMethod,
        checkInTime: a.checkInTime ? new Date(a.checkInTime).toISOString() : '',
      }));
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'REPORT_EXPORTED',
    entityType: 'Report',
    after: { type, format, rowCount: rows.length },
    req,
  });

  const filenameBase = `smartmeet-${type}`;
  let output;

  if (format === 'pdf') {
    output = await buildPdfReport({
      title,
      subtitle,
      headers: columns.map((c) => c.header),
      rows: rows.map((r) => columns.map((c) => r[c.key])),
      filenameBase,
    });
  } else {
    output = await buildSpreadsheetReport({
      title,
      columns,
      rows,
      format: format === 'csv' ? 'csv' : 'xlsx',
      filenameBase,
    });
  }

  res.setHeader('Content-Type', output.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${output.filename}"`);
  return res.send(output.buffer);
});

module.exports = { exportReport };
