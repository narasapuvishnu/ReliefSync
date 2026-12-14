import mongoose from 'mongoose';

export const EMERGENCY_TYPES = [
  'Flood',
  'Earthquake',
  'Cyclone',
  'Fire',
  'Landslide',
  'Medical Emergency',
  'Food Shortage',
  'Other',
];

export const URGENCY_LEVELS = ['Critical', 'High', 'Medium'];

export const SOS_STATUSES = [
  'Requested',
  'Assigned',
  'En Route',
  'Delivered',
  'Cancelled',
  'Reassignment Required',
  'Delivery Issue',
];

const sosRequestSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isGuestRequest: {
      type: Boolean,
      default: false,
    },
    trackingTokenHash: {
      type: String,
      select: false,
    },
    requesterName: {
      type: String,
      required: [true, 'Requester name is required'],
      trim: true,
      maxlength: 100,
    },
    contactNumber: {
      type: String,
      required: [true, 'Contact number is required'],
      trim: true,
    },
    requesterEmail: {
      type: String,
      trim: true,
      lowercase: true,
    },
    emergencyType: {
      type: String,
      enum: EMERGENCY_TYPES,
      required: true,
    },
    urgency: {
      type: String,
      enum: URGENCY_LEVELS,
      required: true,
    },
    requiredItems: [
      {
        itemName: { type: String, required: true, trim: true },
        quantity: { type: Number, required: true, min: 1 },
        unit: { type: String, default: 'kits' },
      },
    ],
    affectedPeople: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      // [longitude, latitude]
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    locationSource: {
      type: String,
      enum: ['gps', 'manual_map', 'manual_text'],
      default: 'gps',
    },
    address: {
      type: String,
      required: [true, 'Address or landmark is required'],
      trim: true,
    },
    landmark: {
      type: String,
      trim: true,
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: SOS_STATUSES,
      default: 'Requested',
    },
    currentAssignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      default: null,
    },
    assignedVolunteer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    priorityScore: {
      type: Number,
      default: 0,
    },
    duplicateWarningDismissed: {
      type: Boolean,
      default: false,
    },
    clientIdempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
    },
    deliveredAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

sosRequestSchema.index({ location: '2dsphere' });
sosRequestSchema.index({ status: 1, urgency: 1, createdAt: -1 });
sosRequestSchema.index({ citizen: 1, createdAt: -1 });

export default mongoose.model('SOSRequest', sosRequestSchema);
