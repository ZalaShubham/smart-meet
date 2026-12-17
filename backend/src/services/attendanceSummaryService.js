const Meeting = require('../models/Meeting');
const Invitation = require('../models/Invitation');
const Attendance = require('../models/Attendance');
const Member = require('../models/Member');
const MemberAttendanceSummary = require('../models/MemberAttendanceSummary');
const AppError = require('../utils/AppError');

function categorizePercentage(pct) {
  if (pct >= 90) return 'Excellent';
  if (pct >= 75) return 'Good';
  if (pct >= 50) return 'Average';
  return 'Needs Improvement';
}

async function recalculateMemberSummary(memberId, organizationId) {
  const invitations = await Invitation.find({ memberId })
    .populate('meetingId', 'status meetingDate isImportant')
    .lean();

  const attendances = await Attendance.find({ memberId, attendeeType: 'member' }).lean();
  const attendanceByMeeting = new Map(
    attendances.map((a) => [a.meetingId.toString(), a])
  );

  let totalMeetingsInvited = 0;
  let eligibleMeetingsInvited = 0;
  let totalAttended = 0;
  let totalAbsences = 0;
  let totalLateArrivals = 0;
  let excusedAbsences = 0;
  let missedImportantMeetings = 0;
  let lastMeetingAttendedAt = null;

  const monthlyMap = new Map();
  const chronological = [];

  for (const inv of invitations) {
    const meeting = inv.meetingId;
    if (!meeting) continue;

    totalMeetingsInvited += 1;
    // Exclude cancelled meetings from denominator
    if (meeting.status === 'cancelled') continue;

    const att = attendanceByMeeting.get(meeting._id.toString());
    const isExcused = inv.isExcused || att?.status === 'excused';
    if (isExcused) {
      excusedAbsences += 1;
      continue;
    }

    // Only completed/active/past-evaluated invitations count toward eligible denominator once resolved
    const isAttended = att && (att.status === 'present' || att.status === 'late');
    const isAbsent = att && att.status === 'absent';
    if (!isAttended && !isAbsent && meeting.status !== 'completed') {
      continue;
    }

    eligibleMeetingsInvited += 1;

    const dateObj = new Date(meeting.meetingDate);
    const monthKey = `${dateObj.getUTCFullYear()}-${String(dateObj.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!monthlyMap.has(monthKey)) {
      monthlyMap.set(monthKey, { month: monthKey, invited: 0, attended: 0, absent: 0, late: 0, percentage: 0 });
    }
    const mStat = monthlyMap.get(monthKey);
    mStat.invited += 1;

    if (isAttended) {
      totalAttended += 1;
      mStat.attended += 1;
      if (att.status === 'late' || att.isLate) {
        totalLateArrivals += 1;
        mStat.late += 1;
      }
      if (!lastMeetingAttendedAt || dateObj > lastMeetingAttendedAt) {
        lastMeetingAttendedAt = dateObj;
      }
      chronological.push({ date: dateObj, attended: true });
    } else if (isAbsent || meeting.status === 'completed') {
      totalAbsences += 1;
      mStat.absent += 1;
      if (meeting.isImportant) {
        missedImportantMeetings += 1;
      }
      chronological.push({ date: dateObj, attended: false });
    }
  }

  chronological.sort((a, b) => b.date - a.date);
  let consecutiveAbsences = 0;
  for (const entry of chronological) {
    if (!entry.attended) consecutiveAbsences += 1;
    else break;
  }

  const attendancePercentage =
    eligibleMeetingsInvited > 0
      ? Math.round((totalAttended / eligibleMeetingsInvited) * 1000) / 10
      : 100;

  const category = categorizePercentage(attendancePercentage);

  const repeatReasons = [];
  if (consecutiveAbsences >= 3) repeatReasons.push('Missed 3+ consecutive meetings');
  if (eligibleMeetingsInvited > 0 && attendancePercentage < 50) {
    repeatReasons.push('Attendance below 50%');
  }
  if (totalLateArrivals >= 3) repeatReasons.push('Frequent late arrivals');
  if (missedImportantMeetings >= 2) repeatReasons.push('Missed multiple important meetings');

  const monthlyHistory = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      percentage: m.invited > 0 ? Math.round((m.attended / m.invited) * 1000) / 10 : 100,
    }));

  const summary = await MemberAttendanceSummary.findOneAndUpdate(
    { memberId },
    {
      $set: {
        organizationId,
        totalMeetingsInvited,
        eligibleMeetingsInvited,
        totalAttended,
        totalAbsences,
        totalLateArrivals,
        excusedAbsences,
        attendancePercentage,
        category,
        lastMeetingAttendedAt,
        consecutiveAbsences,
        missedImportantMeetings,
        isRepeatAbsentee: repeatReasons.length > 0,
        repeatAbsenteeReasons: repeatReasons,
        monthlyHistory,
      },
    },
    { upsert: true, new: true }
  );

  return summary;
}

/**
 * Idempotent Automatic Absent Detection for a completed meeting.
 * Never marks cancelled meetings or approved excused absences as absent.
 */
async function runAbsentDetectionForMeeting(meetingId) {
  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }
  if (meeting.status === 'cancelled') {
    throw new AppError(
      'Cannot run absent detection on a cancelled meeting',
      400,
      'MEETING_CANCELLED'
    );
  }

  const invitations = await Invitation.find({
    meetingId: meeting._id,
    isExcused: false,
  }).lean();

  const existingRecords = await Attendance.find({
    meetingId: meeting._id,
    attendeeType: 'member',
  }).lean();

  const attendedOrRecordedMemberIds = new Set(
    existingRecords
      .filter((r) => r.memberId)
      .map((r) => r.memberId.toString())
  );

  const newlyMarkedAbsent = [];

  for (const inv of invitations) {
    const mId = inv.memberId.toString();
    if (attendedOrRecordedMemberIds.has(mId)) {
      continue;
    }

    try {
      const absentDoc = await Attendance.create({
        meetingId: meeting._id,
        organizationId: meeting.organizationId,
        memberId: inv.memberId,
        attendeeType: 'member',
        status: 'absent',
        verificationMethod: 'auto_absent',
        consentGiven: false,
      });
      newlyMarkedAbsent.push(absentDoc);
    } catch (err) {
      // Duplicate key (11000) keeps repeated runs idempotent
      if (err.code !== 11000) throw err;
    }
  }

  if (meeting.status !== 'completed') {
    meeting.status = 'completed';
  }
  meeting.isAttendanceActive = false;
  meeting.absentDetectionRunAt = new Date();
  await meeting.save();

  // Recalculate summaries for all invited members
  const memberIds = Array.from(new Set(invitations.map((i) => i.memberId.toString())));
  await Promise.all(
    memberIds.map((mId) => recalculateMemberSummary(mId, meeting.organizationId))
  );

  const allAbsent = await Attendance.find({
    meetingId: meeting._id,
    status: 'absent',
  })
    .populate('memberId', 'memberId fullName email mobile')
    .lean();

  return {
    meetingId: meeting._id,
    newlyMarkedCount: newlyMarkedAbsent.length,
    totalAbsentCount: allAbsent.length,
    absentMembers: allAbsent,
  };
}

module.exports = {
  categorizePercentage,
  recalculateMemberSummary,
  runAbsentDetectionForMeeting,
};
