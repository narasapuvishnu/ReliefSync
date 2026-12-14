import Assignment from '../models/Assignment.js';
import DeliveryVerification from '../models/DeliveryVerification.js';
import SOSRequest from '../models/SOSRequest.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import { env } from '../config/env.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  computeOtpDigest,
  decryptRecipientOtp,
  encryptRecipientOtp,
  generateSixDigitOtp,
  hashToken,
  verifyOtpDigest,
} from '../utils/crypto.js';
import { sendEmail } from '../utils/email.js';
import { runWithTransaction } from '../utils/transaction.js';
import { deductReservedInventory } from '../services/inventoryService.js';
import { logActivity, recordStatusHistory } from '../services/activityService.js';
import { createNotification, emitSocketEvent, notifyAdmins } from '../services/notificationService.js';
import { assertValidStatusTransition } from '../services/statusService.js';

async function completeDeliveryAtomic({
  assignment,
  verification,
  actor,
  method = 'otp',
  remarks = 'Delivery verified via recipient OTP',
  session,
}) {
  const sos = await SOSRequest.findById(assignment.sosRequest).session(session || null);
  if (!sos) throw new AppError('Associated SOS request not found.', 404);

  assertValidStatusTransition(sos.status, 'Delivered');
  const prevStatus = sos.status;

  sos.status = 'Delivered';
  sos.deliveredAt = new Date();
  await sos.save(session ? { session } : {});

  assignment.deliveryStatus = 'delivered';
  assignment.deliveredAt = new Date();
  assignment.isActive = false;
  await assignment.save(session ? { session } : {});

  if (verification) {
    verification.isConsumed = true;
    verification.verifiedAt = new Date();
    verification.verifiedBy = actor._id;
    verification.verificationMethod = method;
    verification.recipientEncryptedOtp = undefined;
    if (method === 'commander_exception') {
      verification.exceptionReason = remarks;
    }
    await verification.save(session ? { session } : {});
  }

  await deductReservedInventory(
    assignment.allocatedItems,
    {
      sosRequestId: sos._id,
      assignmentId: assignment._id,
      performedBy: actor._id,
      remarks,
    },
    session
  );

  const profile = await VolunteerProfile.findById(assignment.volunteerProfile).session(
    session || null
  );
  if (profile) {
    profile.activeAssignmentCount = Math.max(0, profile.activeAssignmentCount - 1);
    profile.completedDeliveries += 1;
    const totalAttempts = profile.completedDeliveries + profile.declinedAssignments;
    profile.reliabilityScore = Math.min(
      100,
      Math.max(50, Math.round((profile.completedDeliveries / Math.max(totalAttempts, 1)) * 100))
    );
    if (
      profile.verificationStatus === 'approved' &&
      profile.activeAssignmentCount < profile.maxConcurrentAssignments
    ) {
      profile.availability = 'available';
    }
    await profile.save(session ? { session } : {});
  }

  await recordStatusHistory(
    {
      sosRequest: sos._id,
      assignment: assignment._id,
      previousStatus: prevStatus,
      newStatus: 'Delivered',
      updatedBy: actor,
      remarks,
    },
    session
  );

  await logActivity(
    {
      actor,
      action: method === 'otp' ? 'DELIVERY_OTP_VERIFIED' : 'DELIVERY_COMMANDER_EXCEPTION',
      entityType: 'DeliveryVerification',
      entityId: verification?._id || assignment._id,
      details: { requestId: sos.requestId, method, remarks },
    },
    session
  );

  return { sos, assignment, profile };
}

async function emitCompletionEvents(result) {
  const { sos, assignment } = result;
  const recipients = [assignment.volunteer, sos.citizen].filter(Boolean);

  await createNotification({
    recipientIds: recipients,
    type: 'delivery_completed',
    title: `Delivery Completed: ${sos.requestId}`,
    message: `Relief delivery for ${sos.requestId} has been verified and marked Delivered.`,
    severity: 'success',
    relatedSOS: sos._id,
    relatedAssignment: assignment._id,
  });

  await notifyAdmins({
    type: 'delivery_completed',
    title: `Verified Delivery: ${sos.requestId}`,
    message: `Delivery completed and inventory deducted for ${sos.requestId}.`,
    severity: 'success',
    relatedSOS: sos._id,
    relatedAssignment: assignment._id,
  });

  emitSocketEvent(
    ['role:admin', `sos:${sos._id}`, `user:${assignment.volunteer}`, sos.citizen ? `user:${sos.citizen}` : null],
    'sos:updated',
    { sosRequest: sos }
  );
  emitSocketEvent(['role:admin', `sos:${sos._id}`], 'delivery:verified', {
    requestId: sos.requestId,
    assignmentId: assignment._id,
    deliveredAt: sos.deliveredAt,
  });
  emitSocketEvent('role:admin', 'inventory:updated', { sosId: sos._id });
  emitSocketEvent('role:admin', 'analytics:updated', { event: 'delivery_completed' });
}

export const generateOtp = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id).populate('sosRequest');
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id)) {
    throw new AppError('Only the assigned volunteer can initiate delivery verification.', 403);
  }
  if (!assignment.isActive || !['accepted', 'en_route'].includes(assignment.deliveryStatus)) {
    throw new AppError('Assignment must be active and en route to generate OTP.', 400);
  }

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + env.otpExpiryMinutes * 60 * 1000);
  const otpDigest = computeOtpDigest(otp, assignment._id);
  const recipientEncryptedOtp = encryptRecipientOtp(otp);

  let verification = await DeliveryVerification.findOne({ assignment: assignment._id });
  if (!verification) {
    verification = await DeliveryVerification.create({
      assignment: assignment._id,
      sosRequest: assignment.sosRequest._id,
      otpDigest,
      recipientEncryptedOtp,
      expiresAt,
      attempts: 0,
      maxAttempts: env.otpMaxAttempts,
      lastSentAt: new Date(),
      isConsumed: false,
    });
  } else {
    if (verification.isConsumed) {
      throw new AppError('Delivery has already been verified.', 400);
    }
    verification.otpDigest = otpDigest;
    verification.recipientEncryptedOtp = recipientEncryptedOtp;
    verification.expiresAt = expiresAt;
    verification.attempts = 0;
    verification.lastSentAt = new Date();
    await verification.save();
  }

  const sos = assignment.sosRequest;
  if (sos.requesterEmail) {
    await sendEmail({
      to: sos.requesterEmail,
      subject: `ReliefSync Delivery OTP for ${sos.requestId}`,
      text: `Your ReliefSync verification code for ${sos.requestId} is ${otp}. Share this code with the volunteer only after receiving your relief supplies. Valid for ${env.otpExpiryMinutes} minutes.`,
      html: `<p>Your ReliefSync verification code for <strong>${sos.requestId}</strong> is:</p><h2>${otp}</h2><p>Share this code only after receiving your supplies. Expires in ${env.otpExpiryMinutes} minutes.</p>`,
    });
  }

  // Deliver OTP in real time ONLY to authorized recipient rooms, never to volunteer rooms
  emitSocketEvent(
    [sos.citizen ? `user:${sos.citizen}` : null, `sos-recipient:${sos._id}`],
    'delivery:otp_generated',
    {
      requestId: sos.requestId,
      assignmentId: assignment._id,
      otp,
      expiresAt,
    }
  );

  res.json({
    success: true,
    message: `6-digit verification OTP sent to recipient. Valid for ${env.otpExpiryMinutes} minutes.`,
    expiresAt,
    cooldownSeconds: env.otpResendCooldownSeconds,
  });
});

export const resendOtp = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id).populate('sosRequest');
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id)) {
    throw new AppError('Unauthorized to resend OTP.', 403);
  }

  const verification = await DeliveryVerification.findOne({ assignment: assignment._id });
  if (verification?.isConsumed) {
    throw new AppError('Delivery has already been verified.', 400);
  }

  if (verification?.lastSentAt) {
    const elapsedSeconds = (Date.now() - verification.lastSentAt.getTime()) / 1000;
    if (elapsedSeconds < env.otpResendCooldownSeconds) {
      const wait = Math.ceil(env.otpResendCooldownSeconds - elapsedSeconds);
      throw new AppError(`Please wait ${wait} seconds before resending OTP.`, 429);
    }
  }

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + env.otpExpiryMinutes * 60 * 1000);
  const otpDigest = computeOtpDigest(otp, assignment._id);
  const recipientEncryptedOtp = encryptRecipientOtp(otp);

  if (!verification) {
    await DeliveryVerification.create({
      assignment: assignment._id,
      sosRequest: assignment.sosRequest._id,
      otpDigest,
      recipientEncryptedOtp,
      expiresAt,
      attempts: 0,
      maxAttempts: env.otpMaxAttempts,
      resendCount: 1,
      lastSentAt: new Date(),
    });
  } else {
    verification.otpDigest = otpDigest;
    verification.recipientEncryptedOtp = recipientEncryptedOtp;
    verification.expiresAt = expiresAt;
    verification.attempts = 0;
    verification.resendCount += 1;
    verification.lastSentAt = new Date();
    await verification.save();
  }

  const sos = assignment.sosRequest;
  if (sos.requesterEmail) {
    await sendEmail({
      to: sos.requesterEmail,
      subject: `ReliefSync Delivery OTP (Resent) for ${sos.requestId}`,
      text: `Your new ReliefSync verification code for ${sos.requestId} is ${otp}. Valid for ${env.otpExpiryMinutes} minutes.`,
    });
  }

  emitSocketEvent(
    [sos.citizen ? `user:${sos.citizen}` : null, `sos-recipient:${sos._id}`],
    'delivery:otp_generated',
    {
      requestId: sos.requestId,
      assignmentId: assignment._id,
      otp,
      expiresAt,
    }
  );

  res.json({
    success: true,
    message: 'New verification OTP sent to recipient.',
    expiresAt,
    cooldownSeconds: env.otpResendCooldownSeconds,
  });
});

export const getRecipientOtp = asyncHandler(async (req, res) => {
  if (req.user?.role === 'volunteer') {
    throw new AppError('Volunteers are not permitted to access recipient OTPs.', 403);
  }

  const { id } = req.params;
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new AppError('Assignment not found.', 404);

  const sos = await SOSRequest.findById(assignment.sosRequest).select('+trackingTokenHash');
  if (!sos) throw new AppError('SOS request not found.', 404);

  const isOwner = req.user && sos.citizen && String(sos.citizen) === String(req.user._id);
  const trackingToken = req.query.token || req.headers['x-tracking-token'];
  const isValidGuest =
    trackingToken && sos.trackingTokenHash && hashToken(trackingToken) === sos.trackingTokenHash;

  if (!isOwner && !isValidGuest) {
    throw new AppError('Only the SOS recipient can view this delivery OTP.', 403);
  }

  const verification = await DeliveryVerification.findOne({ assignment: assignment._id }).select(
    '+recipientEncryptedOtp'
  );

  if (
    !verification ||
    verification.isConsumed ||
    !verification.recipientEncryptedOtp ||
    verification.expiresAt <= new Date()
  ) {
    return res.json({ success: true, active: false, otp: null });
  }

  const otp = decryptRecipientOtp(verification.recipientEncryptedOtp);
  res.json({
    success: true,
    active: true,
    otp,
    expiresAt: verification.expiresAt,
  });
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { otp } = req.body;

  const assignment = await Assignment.findById(id);
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id)) {
    throw new AppError('Only the assigned volunteer can verify delivery.', 403);
  }

  const verification = await DeliveryVerification.findOne({ assignment: assignment._id }).select(
    '+otpDigest'
  );
  if (!verification || !verification.otpDigest) {
    throw new AppError('No active OTP found. Request OTP generation first.', 400);
  }
  if (verification.isConsumed) {
    throw new AppError('This OTP has already been used.', 400);
  }
  if (verification.expiresAt <= new Date()) {
    throw new AppError('OTP has expired. Please resend a new OTP.', 400);
  }
  if (verification.attempts >= verification.maxAttempts) {
    throw new AppError(
      'Maximum OTP attempts exceeded. Resend a new OTP or request commander assistance.',
      429
    );
  }

  const isMatch = verifyOtpDigest(String(otp).trim(), assignment._id, verification.otpDigest);
  if (!isMatch) {
    verification.attempts += 1;
    await verification.save();
    const remaining = Math.max(0, verification.maxAttempts - verification.attempts);
    throw new AppError(
      remaining > 0
        ? `Invalid OTP. ${remaining} attempt(s) remaining.`
        : 'Invalid OTP. Maximum attempts reached; resend OTP or contact commander.',
      400
    );
  }

  const result = await runWithTransaction(async (session) => {
    const txAssign = await Assignment.findById(assignment._id).session(session || null);
    const txVerify = await DeliveryVerification.findById(verification._id).session(session || null);
    return completeDeliveryAtomic({
      assignment: txAssign,
      verification: txVerify,
      actor: req.user,
      method: 'otp',
      remarks: 'Delivery confirmed via 6-digit recipient OTP.',
      session,
    });
  });

  await emitCompletionEvents(result);

  res.json({
    success: true,
    message: 'Delivery verified successfully! Supplies deducted and status marked Delivered.',
    sosRequest: result.sos,
    assignment: result.assignment,
  });
});

export const commanderExceptionVerify = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  if (!reason || reason.trim().length < 5) {
    throw new AppError('A detailed audit reason is required for commander exception verification.', 400);
  }

  const result = await runWithTransaction(async (session) => {
    const assignment = await Assignment.findById(id).session(session || null);
    if (!assignment) throw new AppError('Assignment not found.', 404);
    if (!assignment.isActive) throw new AppError('Assignment is no longer active.', 400);

    let verification = await DeliveryVerification.findOne({ assignment: assignment._id }).session(
      session || null
    );
    if (!verification) {
      const [created] = await DeliveryVerification.create(
        [
          {
            assignment: assignment._id,
            sosRequest: assignment.sosRequest,
          },
        ],
        session ? { session } : {}
      );
      verification = created;
    }

    return completeDeliveryAtomic({
      assignment,
      verification,
      actor: req.user,
      method: 'commander_exception',
      remarks: `Commander-assisted verification: ${reason.trim()}`,
      session,
    });
  });

  await emitCompletionEvents(result);

  res.json({
    success: true,
    message: 'Delivery verified via audited commander exception.',
    sosRequest: result.sos,
    assignment: result.assignment,
  });
});
