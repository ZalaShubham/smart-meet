const mongoose = require('mongoose');

const meetingSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Meeting title is required'],
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    meetingDate: {
      type: Date,
      required: [true, 'Meeting date is required'],
    },
    startTime: {
      type: String, // HH:mm
      required: [true, 'Start time is required'],
      trim: true,
    },
    endTime: {
      type: String, // HH:mm
      required: [true, 'End time is required'],
      trim: true,
    },
    venue: {
      type: String,
      required: [true, 'Venue is required'],
      trim: true,
      maxlength: 200,
    },
    meetingType: {
      type: String,
      enum: ['general', 'committee', 'board', 'annual', 'emergency', 'workshop', 'other'],
      default: 'general',
    },
    isImportant: {
      type: Boolean,
      default: false,
    },
    organizerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    organizerName: {
      type: String,
      trim: true,
      default: '',
    },
    qrOpenTime: {
      type: Date,
      default: null,
    },
    qrCloseTime: {
      type: Date,
      default: null,
    },
    gracePeriodMinutes: {
      type: Number,
      min: 0,
      max: 180,
      default: 15,
    },
    qrValiditySeconds: {
      type: Number,
      min: 30,
      max: 900,
      default: 120,
    },
    isAttendanceActive: {
      type: Boolean,
      default: false,
    },
    requireFaceVerification: {
      type: Boolean,
      default: false,
    },
    requireLiveness: {
      type: Boolean,
      default: false,
    },
    requireLocationSignal: {
      type: Boolean,
      default: false,
    },
    venueCoordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      radiusMeters: { type: Number, default: 250 },
    },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'active', 'completed', 'cancelled'],
      default: 'scheduled',
    },
    absentDetectionRunAt: {
      type: Date,
      default: null,
    },
    invitationTemplate: {
      type: String,
      default:
        'Hello {{name}},\n\nYou are invited to our upcoming meeting.\n\nMeeting: {{title}}\nDate: {{date}}\nTime: {{time}}\nVenue: {{venue}}\n\nPlease join us on time.\n\nThank you.',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

meetingSchema.index({ organizationId: 1, meetingDate: -1 });
meetingSchema.index({ status: 1, meetingDate: -1 });

module.exports = mongoose.model('Meeting', meetingSchema);
