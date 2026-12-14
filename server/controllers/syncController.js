import SyncOperation from '../models/SyncOperation.js';
import Assignment from '../models/Assignment.js';
import SOSRequest from '../models/SOSRequest.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { assertValidStatusTransition } from '../services/statusService.js';
import { recordStatusHistory } from '../services/activityService.js';
import { emitSocketEvent, notifyAdmins } from '../services/notificationService.js';

/**
 * Processes queued offline mutations idempotently with conflict detection.
 * Note: OTP delivery verification CANNOT be completed offline; it is recorded as queued_for_verification.
 */
export const processOfflineSync = asyncHandler(async (req, res) => {
  const { operations = [] } = req.body;
  if (!Array.isArray(operations)) {
    throw new AppError('operations must be an array.', 400);
  }

  const results = [];

  for (const op of operations) {
    const { idempotencyKey, operationType, targetId, payload = {}, clientTimestamp } = op;

    if (!idempotencyKey || !operationType) {
      results.push({
        idempotencyKey: idempotencyKey || null,
        status: 'rejected',
        message: 'Missing idempotencyKey or operationType.',
      });
      continue;
    }

    // Duplicate synchronization prevention
    const existingOp = await SyncOperation.findOne({ idempotencyKey }).lean();
    if (existingOp) {
      results.push({
        idempotencyKey,
        status: existingOp.status,
        deduplicated: true,
        serverResponse: existingOp.serverResponse,
        message: 'Operation already processed.',
      });
      continue;
    }

    let status = 'applied';
    let serverResponse = {};
    let errorMessage = '';

    try {
      if (operationType === 'pending_otp_confirmation') {
        status = 'queued_for_verification';
        serverResponse = {
          requiresOnlineOtpVerification: true,
          message:
            'Delivery cannot be marked Verified while offline. Open the task and enter the recipient OTP online.',
        };
      } else if (
        ['accept_assignment', 'start_delivery', 'report_issue'].includes(operationType)
      ) {
        const assignment = await Assignment.findById(targetId);
        if (!assignment) {
          status = 'rejected';
          errorMessage = 'Assignment not found.';
        } else if (String(assignment.volunteer) !== String(req.user._id)) {
          status = 'rejected';
          errorMessage = 'Unauthorized to modify this assignment.';
        } else if (!assignment.isActive) {
          status = 'conflict';
          errorMessage = 'Assignment was closed or reassigned before sync.';
        } else if (operationType === 'accept_assignment') {
          if (assignment.invitationStatus === 'pending') {
            assignment.invitationStatus = 'accepted';
            assignment.deliveryStatus = 'accepted';
            assignment.acceptedAt = clientTimestamp ? new Date(clientTimestamp) : new Date();
            await assignment.save();
            emitSocketEvent(['role:admin', `sos:${assignment.sosRequest}`], 'assignment:updated', {
              assignment,
            });
          }
          serverResponse = { assignmentId: assignment._id, deliveryStatus: assignment.deliveryStatus };
        } else if (operationType === 'start_delivery') {
          const sos = await SOSRequest.findById(assignment.sosRequest);
          if (!sos) {
            status = 'rejected';
            errorMessage = 'SOS request not found.';
          } else if (sos.status === 'En Route') {
            serverResponse = { alreadyEnRoute: true, status: sos.status };
          } else {
            assertValidStatusTransition(sos.status, 'En Route');
            const prev = sos.status;
            sos.status = 'En Route';
            await sos.save();

            assignment.invitationStatus = 'accepted';
            assignment.deliveryStatus = 'en_route';
            assignment.startedAt = clientTimestamp ? new Date(clientTimestamp) : new Date();
            await assignment.save();

            await recordStatusHistory({
              sosRequest: sos._id,
              assignment: assignment._id,
              previousStatus: prev,
              newStatus: 'En Route',
              updatedBy: req.user,
              remarks: 'Synced offline delivery start update.',
            });

            emitSocketEvent(['role:admin', `sos:${sos._id}`], 'sos:updated', { sosRequest: sos });
            serverResponse = { sosStatus: sos.status, assignmentId: assignment._id };
          }
        } else if (operationType === 'report_issue') {
          const sos = await SOSRequest.findById(assignment.sosRequest);
          if (sos && !['Delivered', 'Cancelled'].includes(sos.status)) {
            const prev = sos.status;
            assertValidStatusTransition(prev, 'Delivery Issue');
            sos.status = 'Delivery Issue';
            await sos.save();
            assignment.deliveryStatus = 'issue_reported';
            assignment.issueReport = payload.reason || 'Reported offline';
            await assignment.save();
            await recordStatusHistory({
              sosRequest: sos._id,
              assignment: assignment._id,
              previousStatus: prev,
              newStatus: 'Delivery Issue',
              updatedBy: req.user,
              remarks: `Offline issue report: ${assignment.issueReport}`,
            });
            await notifyAdmins({
              type: 'delayed_response',
              title: `Offline Issue Synced: ${sos.requestId}`,
              message: assignment.issueReport,
              severity: 'warning',
              relatedSOS: sos._id,
            });
            emitSocketEvent(['role:admin', `sos:${sos._id}`], 'sos:updated', { sosRequest: sos });
            serverResponse = { sosStatus: sos.status };
          } else {
            status = 'conflict';
            errorMessage = 'SOS is already closed.';
          }
        }
      } else {
        status = 'rejected';
        errorMessage = `Unsupported sync operationType: ${operationType}`;
      }
    } catch (err) {
      status = err.statusCode === 400 || err.statusCode === 409 ? 'conflict' : 'rejected';
      errorMessage = err.message;
    }

    await SyncOperation.create({
      idempotencyKey,
      user: req.user._id,
      operationType,
      targetId,
      payload,
      clientTimestamp: clientTimestamp ? new Date(clientTimestamp) : new Date(),
      status,
      serverResponse,
      errorMessage,
    });

    if (status === 'conflict' || status === 'rejected') {
      await notifyAdmins({
        type: 'sync_failed',
        title: `Offline Sync ${status.toUpperCase()}`,
        message: `${req.user.name} (${operationType}): ${errorMessage}`,
        severity: 'warning',
      });
    }

    results.push({
      idempotencyKey,
      status,
      serverResponse,
      message: errorMessage || 'Synced successfully.',
    });
  }

  res.json({
    success: true,
    syncedAt: new Date().toISOString(),
    results,
  });
});

export const getSyncStatus = asyncHandler(async (req, res) => {
  const recent = await SyncOperation.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  res.json({
    success: true,
    serverTime: new Date().toISOString(),
    lastOperation: recent[0] || null,
    recentOperations: recent,
  });
});
