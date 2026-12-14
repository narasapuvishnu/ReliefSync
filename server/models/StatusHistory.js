import mongoose from 'mongoose';

const statusHistorySchema = new mongoose.Schema(
  {
    sosRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SOSRequest',
      required: true,
    },
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
    },
    previousStatus: {
      type: String,
    },
    newStatus: {
      type: String,
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedByRole: {
      type: String,
      default: 'system',
    },
    remarks: {
      type: String,
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

statusHistorySchema.index({ sosRequest: 1, timestamp: 1 });

export default mongoose.model('StatusHistory', statusHistorySchema);
