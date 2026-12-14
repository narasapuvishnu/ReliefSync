import mongoose from 'mongoose';

const deliveryVerificationSchema = new mongoose.Schema(
  {
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      required: true,
      unique: true,
    },
    sosRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SOSRequest',
      required: true,
    },
    otpDigest: {
      type: String,
      select: false,
    },
    // Short-lived AES-256-GCM encrypted envelope solely for recipient tracking page display; cleared on verification
    recipientEncryptedOtp: {
      type: String,
      select: false,
    },
    expiresAt: {
      type: Date,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    resendCount: {
      type: Number,
      default: 0,
    },
    lastSentAt: {
      type: Date,
    },
    verifiedAt: {
      type: Date,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    verificationMethod: {
      type: String,
      enum: ['otp', 'commander_exception'],
      default: 'otp',
    },
    exceptionReason: {
      type: String,
      trim: true,
    },
    isConsumed: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

deliveryVerificationSchema.index({ sosRequest: 1 });

export default mongoose.model('DeliveryVerification', deliveryVerificationSchema);
