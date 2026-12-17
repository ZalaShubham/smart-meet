const Meeting = require('../models/Meeting');
const Invitation = require('../models/Invitation');
const Attendance = require('../models/Attendance');
const { recalculateMemberSummary } = require('./attendanceSummaryService');
const { recordAudit } = require('./auditService');
const AppError = require('../utils/AppError');

/**
 * Idempotent absent detection for a completed meeting.
 * Never marks a cancelled meeting or excused/cancelled invitation as absent.
 */
async function runAbsentDetectionForMeeting(meetingId, actorId = null, req = null) {
  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  if (meeting.status === 'cancelled') {
    throw new AppError(
      'Cancelled meetings cannot be processed for absences',
      400,
      'CANCELLED_MEETING_NO_ABSENT'
    );
  }

  const invitations = await Invitation.find({
    meetingId: meeting._id,
    status: { $ne: 'cancelled' },
    isExcused: { $ne: true },
  }).lean();

  const existingRecords = await Attendance.find({
    meetingId: meeting._id,
    memberId: { $ne: null },
  })
    .select('memberId status')
    .lean();

  const existingMemberIds = new Set(existingRecords.map((r) => r.memberId.toString()));

  const absentDocs = [];
  for (const inv of invitations) {
    const mIdStr = inv.memberId.toString();
    if (!existingMemberIds.has(mIdStr)) {
      absentDocs.push({
        meetingId: meeting._id,
        organizationId: meeting.organizationId,
        memberId: inv.memberId,
        attendeeType: 'member',
        status: 'absent',
        isManualOverride: false,
      });
    }
  }

  let newlyMarkedAbsent = 0;
  if (absentDocs.length > 0) {
    try {
      const inserted = await Attendance.insertMany(absentDocs, { ordered: false });
      newlyMarkedAbsent = inserted.length;
    } catch (err) {
      // Ignore duplicate key errors from concurrent runs (idempotency guarantee)
      if (err.code !== 11000 && !err.writeErrors) {
        throw err;
      }
      newlyMarkedAbsent = err.insertedDocs ? err.insertedDocs.length : 0;
    }
  }

  if (meeting.status !== 'completed') {
    meeting.status = 'completed';
  }
  meeting.isAttendanceActive = false;
  meeting.absentProcessedAt = new Date();
  await meeting.save();

  // Recalculate attendance summaries for all non-cancelled invited members
  const allInvites = await Invitation.find({ meetingId: meeting._id }).select('memberId').lean();
  await Promise.all(
    allInvites.map((inv) => recalculateMemberSummary(inv.memberId, meeting.organizationId))
  );

  await recordAudit({
    actorId,
    action: 'ABSENT_DETECTION_EXECUTED',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: {
      newlyMarkedAbsent,
      totalEligibleInvited: invitations.length,
    },
    req,
  });

  return {
    meetingId: meeting._id,
    newlyMarkedAbsent,
    totalEligibleInvited: invitations.length,
    processedAt: meeting.absentProcessedAt,
  };
}

module.exports = {
  runAbsentDetectionForMeeting,
};
