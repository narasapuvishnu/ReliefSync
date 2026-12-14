import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: [
        'new_sos',
        'critical_emergency',
        'volunteer_approval',
        'new_assignment',
        'assignment_accepted',
        'assignment_declined',
        'delivery_started',
        'delivery_completed',
        'low_inventory',
        'delayed_response',
        'sync_failed',
        'system',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: ['info', 'warning', 'critical', 'success'],
      default: 'info',
    },
    relatedSOS: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SOSRequest',
    },
    relatedAssignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
