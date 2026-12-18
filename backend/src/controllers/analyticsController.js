const Meeting = require('../models/Meeting');
const Attendance = require('../models/Attendance');
const Member = require('../models/Member');
const MemberAttendanceSummary = require('../models/MemberAttendanceSummary');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');
const {
  runAbsentDetectionForMeeting,
  recalculateMemberSummary,
} = require('../services/attendanceSummaryService');

const detectAbsentForMeeting = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const result = await runAbsentDetectionForMeeting(meetingId);

  await recordAudit({
    actorId: req.user._id,
    action: 'ABSENT_DETECTION_EXECUTED',
    entityType: 'Meeting',
    entityId: meetingId,
    after: {
      newlyMarkedCount: result.newlyMarkedCount,
      totalAbsentCount: result.totalAbsentCount,
    },
    req,
  });

  return sendSuccess(res, {
    message: `Absent detection complete. ${result.newlyMarkedCount} newly marked absent (${result.totalAbsentCount} total absent).`,
    data: result,
  });
});

const listAbsentMembers = asyncHandler(async (req, res) => {
  const { meetingId = 'all', organizationId = 'all' } = req.query;
  const scopedOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;
  const filter = { status: 'absent', attendeeType: 'member' };
  if (meetingId !== 'all') filter.meetingId = meetingId;
  if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;

  const items = await Attendance.find(filter)
    .populate('memberId', 'memberId fullName email mobile')
    .populate('meetingId', 'title meetingDate startTime venue status')
    .populate('organizationId', 'name code')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  const seen = new Set();
  const validItems = [];
  for (const item of items) {
    if (!item.meetingId || !item.memberId) continue;
    const key = `${item.meetingId._id}-${item.memberId._id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    validItems.push({ ...item, id: item._id });
  }

  return sendSuccess(res, {
    message: 'Absent members retrieved',
    data: { items: validItems },
  });
});

const listPresentMembers = asyncHandler(async (req, res) => {
  const { meetingId = 'all', organizationId = 'all' } = req.query;
  const scopedOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;
  const filter = { status: { $in: ['present', 'late'] } };
  if (meetingId !== 'all') filter.meetingId = meetingId;
  if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;

  const items = await Attendance.find(filter)
    .populate('memberId', 'memberId fullName email mobile')
    .populate('meetingId', 'title meetingDate startTime venue')
    .populate('organizationId', 'name code')
    .sort({ checkInTime: -1, createdAt: -1 })
    .limit(200)
    .lean();

  const seen = new Set();
  const validItems = [];
  for (const item of items) {
    if (!item.meetingId) continue;
    if (item.attendeeType === 'member' && !item.memberId) continue;
    const attendeeKey = item.memberId?._id || item.guestId || item._id;
    const key = `${item.meetingId._id}-${attendeeKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    validItems.push({ ...item, id: item._id });
  }

  return sendSuccess(res, {
    message: 'Present members retrieved',
    data: { items: validItems },
  });
});

const listAttendanceSummaries = asyncHandler(async (req, res) => {
  const { organizationId = 'all', repeatOnly = 'false' } = req.query;
  const scopedOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;
  const filter = {};
  if (scopedOrgId !== 'all') filter.organizationId = scopedOrgId;
  if (repeatOnly === 'true') filter.isRepeatAbsentee = true;

  const summaries = await MemberAttendanceSummary.find(filter)
    .populate('memberId', 'memberId fullName email mobile status')
    .populate('organizationId', 'name code')
    .sort({ attendancePercentage: 1, consecutiveAbsences: -1 })
    .limit(200)
    .lean();

  return sendSuccess(res, {
    message: 'Attendance summaries retrieved',
    data: { items: summaries.map((s) => ({ ...s, id: s._id })) },
  });
});

const addRepeatAbsenteeFollowUp = asyncHandler(async (req, res) => {
  const { memberId } = req.params;
  const { remarks = '', actionNote = '' } = req.body;

  const summary = await MemberAttendanceSummary.findOne({ memberId });
  if (!summary) {
    throw new AppError('Attendance summary not found for member', 404, 'SUMMARY_NOT_FOUND');
  }

  if (remarks) {
    summary.followUpRemarks = remarks;
  }
  if (actionNote) {
    summary.followUpActions.push({
      note: actionNote,
      recordedBy: req.user._id,
      recordedAt: new Date(),
    });
  }
  await summary.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'REPEAT_ABSENTEE_FOLLOWUP',
    entityType: 'Member',
    entityId: memberId,
    after: { remarks, actionNote },
    req,
  });

  return sendSuccess(res, {
    message: 'Follow-up action recorded',
    data: { summary: { ...summary.toObject(), id: summary._id } },
  });
});

const getAnalyticsDashboard = asyncHandler(async (req, res) => {
  const { organizationId = 'all' } = req.query;
  const scopedOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;
  const orgFilter = scopedOrgId !== 'all' ? { organizationId: scopedOrgId } : {};

  const [
    totalMembers,
    totalMeetings,
    presentCount,
    absentCount,
    lateCount,
    repeatAbsenteeCount,
    summaries,
    recentMeetings,
  ] = await Promise.all([
    Member.countDocuments(orgFilter),
    Meeting.countDocuments(orgFilter),
    Attendance.countDocuments({ ...orgFilter, status: { $in: ['present', 'late'] } }),
    Attendance.countDocuments({ ...orgFilter, status: 'absent' }),
    Attendance.countDocuments({ ...orgFilter, status: 'late' }),
    MemberAttendanceSummary.countDocuments({ ...orgFilter, isRepeatAbsentee: true }),
    MemberAttendanceSummary.find(orgFilter).select('attendancePercentage').lean(),
    Meeting.find({ ...orgFilter, status: { $in: ['active', 'completed'] } })
      .sort({ meetingDate: -1 })
      .limit(8)
      .lean(),
  ]);

  const avgAttendance =
    summaries.length > 0
      ? Math.round(
          (summaries.reduce((acc, s) => acc + s.attendancePercentage, 0) / summaries.length) * 10
        ) / 10
      : 0;

  const meetingStats = await Promise.all(
    recentMeetings.map(async (m) => {
      const [present, absent, late] = await Promise.all([
        Attendance.countDocuments({ meetingId: m._id, status: { $in: ['present', 'late'] } }),
        Attendance.countDocuments({ meetingId: m._id, status: 'absent' }),
        Attendance.countDocuments({ meetingId: m._id, status: 'late' }),
      ]);
      return {
        name: m.title.slice(0, 20),
        date: new Date(m.meetingDate).toISOString().split('T')[0],
        present,
        absent,
        late,
      };
    })
  );

  return sendSuccess(res, {
    message: 'Analytics retrieved',
    data: {
      overview: {
        totalMembers,
        totalMeetings,
        presentCount,
        absentCount,
        lateCount,
        repeatAbsenteeCount,
        averageAttendancePercentage: avgAttendance,
      },
      meetingWiseChart: meetingStats.reverse(),
    },
  });
});

// Member Self-History & Score
const getMyAttendanceHistory = asyncHandler(async (req, res) => {
  const member = await Member.findOne({
    $or: [{ userId: req.user._id }, { email: req.user.email }, { mobile: req.user.mobile }],
  }).lean();

  if (!member) {
    return sendSuccess(res, {
      message: 'No linked member profile found',
      data: { member: null, summary: null, records: [] },
    });
  }

  const summary = await recalculateMemberSummary(member._id, member.organizationId);
  const records = await Attendance.find({ memberId: member._id })
    .populate('meetingId', 'title meetingDate startTime endTime venue status')
    .sort({ createdAt: -1 })
    .lean();

  const validRecords = records
    .filter((r) => Boolean(r.meetingId))
    .map((r) => ({ ...r, id: r._id }));

  return sendSuccess(res, {
    message: 'Personal attendance history retrieved',
    data: {
      member: { ...member, id: member._id },
      summary,
      records: validRecords,
    },
  });
});

module.exports = {
  detectAbsentForMeeting,
  listAbsentMembers,
  listPresentMembers,
  listAttendanceSummaries,
  addRepeatAbsenteeFollowUp,
  getAnalyticsDashboard,
  getMyAttendanceHistory,
};
