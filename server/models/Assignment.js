import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema(
  {
    sosRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SOSRequest',
      required: true,
    },
    volunteer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    volunteerProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VolunteerProfile',
      required: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    distributionCenter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DistributionCenter',
    },
    allocatedItems: [
      {
        inventoryItem: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'InventoryItem',
        },
        itemName: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unit: { type: String, default: 'kits' },
      },
    ],
    invitationStatus: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'superseded'],
      default: 'pending',
    },
    deliveryStatus: {
      type: String,
      enum: [
        'pending_acceptance',
        'accepted',
        'en_route',
        'delivered',
        'cancelled',
        'issue_reported',
        'reassignment_required',
      ],
      default: 'pending_acceptance',
    },
    matchScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    distanceKm: {
      type: Number,
      min: 0,
    },
    recommendationReason: {
      type: String,
      trim: true,
    },
    isManualOverride: {
      type: Boolean,
      default: false,
    },
    overrideReason: {
      type: String,
      trim: true,
    },
    declineReason: {
      type: String,
      trim: true,
    },
    issueReport: {
      type: String,
      trim: true,
    },
    acceptedAt: {
      type: Date,
    },
    startedAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Prevent concurrent active assignments for the same SOS request
assignmentSchema.index(
  { sosRequest: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
assignmentSchema.index({ volunteer: 1, isActive: 1, createdAt: -1 });

export default mongoose.model('Assignment', assignmentSchema);
