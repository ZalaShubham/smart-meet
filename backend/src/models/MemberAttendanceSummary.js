const mongoose = require('mongoose');

const monthlyStatSchema = new mongoose.Schema(
  {
    month: { type: String, required: true }, // YYYY-MM
    invited: { type: Number, default: 0 },
    attended: { type: Number, default: 0 },
    absent: { type: Number, default: 0 },
    late: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
  },
  { _id: false }
);

const memberAttendanceSummarySchema = new mongoose.Schema(
  {
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    totalMeetingsInvited: { type: Number, default: 0 },
    eligibleMeetingsInvited: { type: Number, default: 0 },
    totalAttended: { type: Number, default: 0 },
    totalAbsences: { type: Number, default: 0 },
    totalLateArrivals: { type: Number, default: 0 },
    excusedAbsences: { type: Number, default: 0 },
    attendancePercentage: { type: Number, default: 100 },
    category: {
      type: String,
      enum: ['Excellent', 'Good', 'Average', 'Needs Improvement'],
      default: 'Excellent',
    },
    lastMeetingAttendedAt: { type: Date, default: null },
    consecutiveAbsences: { type: Number, default: 0 },
    missedImportantMeetings: { type: Number, default: 0 },
    isRepeatAbsentee: { type: Boolean, default: false },
    repeatAbsenteeReasons: { type: [String], default: [] },
    followUpRemarks: { type: String, default: '' },
    followUpActions: {
      type: [
        {
          note: String,
          recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          recordedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    monthlyHistory: {
      type: [monthlyStatSchema],
      default: [],
    },
  },
  { timestamps: true }
);

memberAttendanceSummarySchema.index({ memberId: 1 }, { unique: true });
memberAttendanceSummarySchema.index({ organizationId: 1, isRepeatAbsentee: 1 });
memberAttendanceSummarySchema.index({ organizationId: 1, attendancePercentage: 1 });

module.exports = mongoose.model('MemberAttendanceSummary', memberAttendanceSummarySchema);
