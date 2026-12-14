import Assignment from '../models/Assignment.js';
import SOSRequest from '../models/SOSRequest.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import DistributionCenter from '../models/DistributionCenter.js';
import User from '../models/User.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { runWithTransaction } from '../utils/transaction.js';
import {
  reserveInventoryItems,
  releaseReservedInventory,
  checkAndNotifyLowStock,
} from '../services/inventoryService.js';
import { scoreVolunteerCandidate } from '../services/matchingService.js';
import { logActivity, recordStatusHistory } from '../services/activityService.js';
import { createNotification, emitSocketEvent, notifyAdmins } from '../services/notificationService.js';
import { assertValidStatusTransition } from '../services/statusService.js';
import { env } from '../config/env.js';

function haversineKm([lng1, lat1], [lng2, lat2]) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const createAssignment = asyncHandler(async (req, res) => {
  const {
    sosRequestId,
    volunteerId,
    distributionCenterId,
    allocatedItems = [],
    isManualOverride = false,
    overrideReason = '',
  } = req.body;

  if (isManualOverride && !overrideReason.trim()) {
    throw new AppError('Override reason is required when manually overriding recommendations.', 400);
  }

  let lowStockToNotify = [];

  const result = await runWithTransaction(async (session) => {
    const sos = await SOSRequest.findById(sosRequestId).session(session || null);
    if (!sos) throw new AppError('SOS request not found.', 404);

    if (!['Requested', 'Reassignment Required', 'Delivery Issue'].includes(sos.status)) {
      throw new AppError(
        `SOS ${sos.requestId} cannot be assigned while in '${sos.status}' status.`,
        400
      );
    }

    const existingActive = await Assignment.findOne({
      sosRequest: sos._id,
      isActive: true,
    }).session(session || null);
    if (existingActive) {
      throw new AppError('An active assignment already exists for this SOS request.', 409);
    }

    let profile = await VolunteerProfile.findOne({ user: volunteerId }).session(session || null);
    if (!profile) {
      profile = await VolunteerProfile.findById(volunteerId).session(session || null);
    }
    if (!profile) throw new AppError('Volunteer profile not found.', 404);

    const volunteerUser = await User.findById(profile.user).session(session || null);
    if (!volunteerUser || volunteerUser.isSuspended) {
      throw new AppError('Selected volunteer account is suspended or unavailable.', 400);
    }
    if (profile.verificationStatus !== 'approved') {
      throw new AppError('Only administrator-verified volunteers can be assigned.', 400);
    }
    if (profile.availability !== 'available') {
      throw new AppError('Selected volunteer is currently not available.', 409);
    }
    if (profile.activeAssignmentCount >= profile.maxConcurrentAssignments) {
      throw new AppError('Volunteer has reached maximum concurrent assignments.', 409);
    }

    let center = null;
    if (distributionCenterId) {
      center = await DistributionCenter.findById(distributionCenterId).session(session || null);
      if (!center) throw new AppError('Distribution center not found.', 404);
    }

    const distKm = haversineKm(profile.location.coordinates, sos.location.coordinates);
    const score = scoreVolunteerCandidate(
      profile,
      sos,
      distKm,
      env.defaultServiceRadiusKm || 25
    );

    // Create assignment first to obtain its _id for InventoryTransaction linkage
    const [assignment] = await Assignment.create(
      [
        {
          sosRequest: sos._id,
          volunteer: volunteerUser._id,
          volunteerProfile: profile._id,
          assignedBy: req.user._id,
          distributionCenter: center?._id || null,
          allocatedItems: [],
          invitationStatus: 'pending',
          deliveryStatus: 'pending_acceptance',
          matchScore: score.matchingScore,
          distanceKm: score.distanceKm,
          recommendationReason: score.reason,
          isManualOverride: Boolean(isManualOverride),
          overrideReason,
          isActive: true,
        },
      ],
      session ? { session } : {}
    );

    if (Array.isArray(allocatedItems) && allocatedItems.length > 0) {
      const { reservedItems, lowStockItems } = await reserveInventoryItems(
        allocatedItems,
        {
          sosRequestId: sos._id,
          assignmentId: assignment._id,
          performedBy: req.user._id,
          remarks: `Reserved for ${sos.requestId} dispatch`,
        },
        session
      );
      assignment.allocatedItems = reservedItems;
      await assignment.save(session ? { session } : {});
      lowStockToNotify = lowStockItems;
    }

    const prevStatus = sos.status;
    sos.status = 'Assigned';
    sos.currentAssignment = assignment._id;
    sos.assignedVolunteer = volunteerUser._id;
    await sos.save(session ? { session } : {});

    profile.activeAssignmentCount += 1;
    if (profile.activeAssignmentCount >= profile.maxConcurrentAssignments) {
      profile.availability = 'busy';
    }
    await profile.save(session ? { session } : {});

    await recordStatusHistory(
      {
        sosRequest: sos._id,
        assignment: assignment._id,
        previousStatus: prevStatus,
        newStatus: 'Assigned',
        updatedBy: req.user,
        remarks: isManualOverride
          ? `Assigned to ${volunteerUser.name} (Manual Override: ${overrideReason})`
          : `Assigned to ${volunteerUser.name} (Match Score: ${score.matchingScore}/100)`,
      },
      session
    );

    await logActivity(
      {
        actor: req.user,
        action: 'ASSIGNMENT_CREATED',
        entityType: 'Assignment',
        entityId: assignment._id,
        details: {
          requestId: sos.requestId,
          volunteerName: volunteerUser.name,
          matchScore: score.matchingScore,
          isManualOverride,
        },
        ipAddress: req.ip,
      },
      session
    );

    return { assignment, sos, volunteerUser };
  });

  for (const item of lowStockToNotify) {
    await checkAndNotifyLowStock(item);
  }

  await createNotification({
    recipientIds: [result.volunteerUser._id],
    type: 'new_assignment',
    title: `New Assignment: ${result.sos.requestId}`,
    message: `${result.sos.urgency} ${result.sos.emergencyType} at ${result.sos.address}. Review and accept task.`,
    severity: result.sos.urgency === 'Critical' ? 'critical' : 'warning',
    relatedSOS: result.sos._id,
    relatedAssignment: result.assignment._id,
  });

  if (result.sos.citizen) {
    await createNotification({
      recipientIds: [result.sos.citizen],
      type: 'system',
      title: `Volunteer Assigned (${result.sos.requestId})`,
      message: `${result.volunteerUser.name} has been assigned to your relief request.`,
      severity: 'info',
      relatedSOS: result.sos._id,
      relatedAssignment: result.assignment._id,
    });
  }

  const populatedAssignment = await Assignment.findById(result.assignment._id)
    .populate('sosRequest')
    .populate('volunteer', 'name phone')
    .populate('distributionCenter', 'name address location');

  emitSocketEvent(
    ['role:admin', `user:${result.volunteerUser._id}`, `sos:${result.sos._id}`],
    'assignment:created',
    { assignment: populatedAssignment, sosRequest: result.sos }
  );
  emitSocketEvent(['role:admin', `sos:${result.sos._id}`], 'sos:updated', {
    sosRequest: result.sos,
  });
  emitSocketEvent('role:admin', 'inventory:updated', { sosId: result.sos._id });

  res.status(201).json({
    success: true,
    message: 'Volunteer assigned and inventory reserved successfully.',
    assignment: populatedAssignment,
  });
});

export const getMyTasks = asyncHandler(async (req, res) => {
  const assignments = await Assignment.find({ volunteer: req.user._id })
    .populate('sosRequest')
    .populate('distributionCenter', 'name address location contactPhone')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    count: assignments.length,
    assignments,
    syncedAt: new Date().toISOString(),
  });
});

export const acceptAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id).populate('sosRequest');
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id)) {
    throw new AppError('Only the assigned volunteer can accept this invitation.', 403);
  }
  if (!assignment.isActive) {
    throw new AppError('This assignment is no longer active.', 400);
  }
  if (assignment.invitationStatus === 'accepted') {
    return res.json({ success: true, assignment, message: 'Assignment already accepted.' });
  }
  if (assignment.invitationStatus !== 'pending') {
    throw new AppError(`Cannot accept assignment in '${assignment.invitationStatus}' state.`, 400);
  }

  assignment.invitationStatus = 'accepted';
  assignment.deliveryStatus = 'accepted';
  assignment.acceptedAt = new Date();
  await assignment.save();

  await recordStatusHistory({
    sosRequest: assignment.sosRequest._id,
    assignment: assignment._id,
    previousStatus: assignment.sosRequest.status,
    newStatus: assignment.sosRequest.status,
    updatedBy: req.user,
    remarks: `Volunteer ${req.user.name} accepted the dispatch invitation.`,
  });

  await logActivity({
    actor: req.user,
    action: 'ASSIGNMENT_ACCEPTED',
    entityType: 'Assignment',
    entityId: assignment._id,
    details: { requestId: assignment.sosRequest.requestId },
    ipAddress: req.ip,
  });

  await notifyAdmins({
    type: 'assignment_accepted',
    title: `Assignment Accepted: ${assignment.sosRequest.requestId}`,
    message: `${req.user.name} accepted the assignment and is preparing pickup.`,
    severity: 'success',
    relatedSOS: assignment.sosRequest._id,
    relatedAssignment: assignment._id,
  });

  emitSocketEvent(
    ['role:admin', `sos:${assignment.sosRequest._id}`, `user:${req.user._id}`],
    'assignment:updated',
    { assignment }
  );

  res.json({
    success: true,
    message: 'Assignment accepted.',
    assignment,
  });
});

export const declineAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason = 'Unable to reach location' } = req.body;

  const updated = await runWithTransaction(async (session) => {
    const assignment = await Assignment.findById(id).session(session || null);
    if (!assignment) throw new AppError('Assignment not found.', 404);
    if (String(assignment.volunteer) !== String(req.user._id)) {
      throw new AppError('Only the assigned volunteer can decline this assignment.', 403);
    }
    if (!assignment.isActive) {
      throw new AppError('Assignment is no longer active.', 400);
    }
    if (assignment.deliveryStatus === 'delivered') {
      throw new AppError('Delivered assignments cannot be declined.', 400);
    }

    assignment.invitationStatus = 'declined';
    assignment.deliveryStatus = 'reassignment_required';
    assignment.declineReason = reason;
    assignment.isActive = false;
    await assignment.save(session ? { session } : {});

    const sos = await SOSRequest.findById(assignment.sosRequest).session(session || null);
    if (sos) {
      const prevStatus = sos.status;
      assertValidStatusTransition(prevStatus, 'Reassignment Required');
      sos.status = 'Reassignment Required';
      sos.currentAssignment = null;
      sos.assignedVolunteer = null;
      await sos.save(session ? { session } : {});

      await recordStatusHistory(
        {
          sosRequest: sos._id,
          assignment: assignment._id,
          previousStatus: prevStatus,
          newStatus: 'Reassignment Required',
          updatedBy: req.user,
          remarks: `Volunteer declined assignment: ${reason}`,
        },
        session
      );
    }

    await releaseReservedInventory(
      assignment.allocatedItems,
      {
        sosRequestId: assignment.sosRequest,
        assignmentId: assignment._id,
        performedBy: req.user._id,
        remarks: `Released after volunteer declined: ${reason}`,
      },
      session
    );

    const profile = await VolunteerProfile.findById(assignment.volunteerProfile).session(
      session || null
    );
    if (profile) {
      profile.activeAssignmentCount = Math.max(0, profile.activeAssignmentCount - 1);
      profile.declinedAssignments += 1;
      if (profile.availability === 'busy' && profile.activeAssignmentCount < profile.maxConcurrentAssignments) {
        profile.availability = 'available';
      }
      await profile.save(session ? { session } : {});
    }

    return { assignment, sos };
  });

  await notifyAdmins({
    type: 'assignment_declined',
    title: `Assignment Declined: ${updated.sos?.requestId}`,
    message: `${req.user.name} declined the assignment (${reason}). Reassignment required.`,
    severity: 'warning',
    relatedSOS: updated.sos?._id,
    relatedAssignment: updated.assignment._id,
  });

  emitSocketEvent(['role:admin', `sos:${updated.sos?._id}`], 'sos:updated', {
    sosRequest: updated.sos,
  });
  emitSocketEvent('role:admin', 'inventory:updated', { sosId: updated.sos?._id });

  res.json({
    success: true,
    message: 'Assignment declined and returned to Command Center for reassignment.',
    assignment: updated.assignment,
  });
});

export const startDelivery = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id)) {
    throw new AppError('Unauthorized to start this delivery.', 403);
  }
  if (!assignment.isActive || assignment.invitationStatus !== 'accepted') {
    throw new AppError('Accept the assignment before starting delivery.', 400);
  }
  if (assignment.deliveryStatus === 'en_route') {
    return res.json({ success: true, assignment, message: 'Delivery is already en route.' });
  }

  const sos = await SOSRequest.findById(assignment.sosRequest);
  if (!sos) throw new AppError('Associated SOS request not found.', 404);

  assertValidStatusTransition(sos.status, 'En Route');
  const prevStatus = sos.status;
  sos.status = 'En Route';
  await sos.save();

  assignment.deliveryStatus = 'en_route';
  assignment.startedAt = new Date();
  await assignment.save();

  await recordStatusHistory({
    sosRequest: sos._id,
    assignment: assignment._id,
    previousStatus: prevStatus,
    newStatus: 'En Route',
    updatedBy: req.user,
    remarks: `${req.user.name} picked up supplies and is en route.`,
  });

  await logActivity({
    actor: req.user,
    action: 'DELIVERY_STARTED',
    entityType: 'Assignment',
    entityId: assignment._id,
    details: { requestId: sos.requestId },
    ipAddress: req.ip,
  });

  if (sos.citizen) {
    await createNotification({
      recipientIds: [sos.citizen],
      type: 'delivery_started',
      title: `Help En Route: ${sos.requestId}`,
      message: `${req.user.name} is on the way with your relief supplies.`,
      severity: 'info',
      relatedSOS: sos._id,
      relatedAssignment: assignment._id,
    });
  }

  await notifyAdmins({
    type: 'delivery_started',
    title: `Delivery Started: ${sos.requestId}`,
    message: `${req.user.name} is now en route to ${sos.address}.`,
    severity: 'info',
    relatedSOS: sos._id,
    relatedAssignment: assignment._id,
  });

  emitSocketEvent(
    ['role:admin', `sos:${sos._id}`, sos.citizen ? `user:${sos.citizen}` : null],
    'sos:updated',
    { sosRequest: sos }
  );

  res.json({
    success: true,
    message: 'Delivery started. Status updated to En Route.',
    assignment,
    sosRequest: sos,
  });
});

export const reportDeliveryIssue = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason = 'Access blocked or recipient unreachable' } = req.body;

  const assignment = await Assignment.findById(id);
  if (!assignment) throw new AppError('Assignment not found.', 404);
  if (String(assignment.volunteer) !== String(req.user._id) && req.user.role !== 'admin') {
    throw new AppError('Unauthorized to report an issue for this assignment.', 403);
  }

  const sos = await SOSRequest.findById(assignment.sosRequest);
  if (!sos) throw new AppError('Associated SOS request not found.', 404);

  assertValidStatusTransition(sos.status, 'Delivery Issue');
  const prevStatus = sos.status;
  sos.status = 'Delivery Issue';
  await sos.save();

  assignment.deliveryStatus = 'issue_reported';
  assignment.issueReport = reason;
  await assignment.save();

  await recordStatusHistory({
    sosRequest: sos._id,
    assignment: assignment._id,
    previousStatus: prevStatus,
    newStatus: 'Delivery Issue',
    updatedBy: req.user,
    remarks: `Issue reported: ${reason}`,
  });

  await notifyAdmins({
    type: 'delayed_response',
    title: `Delivery Issue: ${sos.requestId}`,
    message: `${req.user.name} reported an issue: ${reason}`,
    severity: 'critical',
    relatedSOS: sos._id,
    relatedAssignment: assignment._id,
  });

  emitSocketEvent(['role:admin', `sos:${sos._id}`], 'sos:updated', { sosRequest: sos });

  res.json({
    success: true,
    message: 'Delivery issue reported to Incident Command.',
    assignment,
    sosRequest: sos,
  });
});

export const reassignAssignment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason = 'Reassigned by Incident Commander' } = req.body;

  const result = await runWithTransaction(async (session) => {
    const assignment = await Assignment.findById(id).session(session || null);
    if (!assignment) throw new AppError('Assignment not found.', 404);
    if (!assignment.isActive) {
      throw new AppError('Assignment is already closed.', 400);
    }

    assignment.invitationStatus = 'superseded';
    assignment.deliveryStatus = 'reassignment_required';
    assignment.isActive = false;
    await assignment.save(session ? { session } : {});

    const sos = await SOSRequest.findById(assignment.sosRequest).session(session || null);
    if (sos) {
      const prevStatus = sos.status;
      assertValidStatusTransition(prevStatus, 'Reassignment Required');
      sos.status = 'Reassignment Required';
      sos.currentAssignment = null;
      sos.assignedVolunteer = null;
      await sos.save(session ? { session } : {});

      await recordStatusHistory(
        {
          sosRequest: sos._id,
          assignment: assignment._id,
          previousStatus: prevStatus,
          newStatus: 'Reassignment Required',
          updatedBy: req.user,
          remarks: reason,
        },
        session
      );
    }

    await releaseReservedInventory(
      assignment.allocatedItems,
      {
        sosRequestId: assignment.sosRequest,
        assignmentId: assignment._id,
        performedBy: req.user._id,
        remarks: `Released for reassignment: ${reason}`,
      },
      session
    );

    const profile = await VolunteerProfile.findById(assignment.volunteerProfile).session(
      session || null
    );
    if (profile) {
      profile.activeAssignmentCount = Math.max(0, profile.activeAssignmentCount - 1);
      if (profile.availability === 'busy' && profile.activeAssignmentCount < profile.maxConcurrentAssignments) {
        profile.availability = 'available';
      }
      await profile.save(session ? { session } : {});
    }

    return { assignment, sos };
  });

  emitSocketEvent(
    ['role:admin', `user:${result.assignment.volunteer}`, `sos:${result.sos?._id}`],
    'sos:updated',
    { sosRequest: result.sos }
  );
  emitSocketEvent('role:admin', 'inventory:updated', { sosId: result.sos?._id });

  res.json({
    success: true,
    message: 'Assignment released. SOS is ready for reassignment.',
    sosRequest: result.sos,
  });
});
