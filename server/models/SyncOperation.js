import mongoose from 'mongoose';

const syncOperationSchema = new mongoose.Schema(
  {
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    operationType: {
      type: String,
      enum: [
        'accept_assignment',
        'decline_assignment',
        'start_delivery',
        'report_issue',
        'pending_otp_confirmation',
        'sos_create',
      ],
      required: true,
    },
    targetId: {
      type: String,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
    },
    clientTimestamp: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['applied', 'conflict', 'rejected', 'queued_for_verification'],
      required: true,
    },
    serverResponse: {
      type: mongoose.Schema.Types.Mixed,
    },
    errorMessage: {
      type: String,
    },
  },
  { timestamps: true }
);

syncOperationSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('SyncOperation', syncOperationSchema);
