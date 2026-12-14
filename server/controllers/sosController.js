import SOSRequest from '../models/SOSRequest.js';
import Assignment from '../models/Assignment.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import StatusHistory from '../models/StatusHistory.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { generateRandomToken, generateRequestCode, hashToken } from '../utils/crypto.js';
import { runWithTransaction } from '../utils/transaction.js';
import { logActivity, recordStatusHistory } from '../services/activityService.js';
import { emitSocketEvent, notifyAdmins, createNotification } from '../services/notificationService.js';
import { assertValidStatusTransition, computePriorityScore } from '../services/statusService.js';
import { releaseReservedInventory } from '../services/inventoryService.js';

function parseJsonField(val, fallback) {
  if (typeof val !== 'string') return val ?? fallback;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

export async function verifySosAccess(sos, req) {
  if (!sos) throw new AppError('SOS request not found.', 404);
  if (req.user?.role === 'admin') return 'admin';
  if (req.user && sos.citizen && String(sos.citizen) === String(req.user._id)) return 'citizen';
  if (req.user && sos.assignedVolunteer && String(sos.assignedVolunteer) === String(req.user._id)) {
    return 'volunteer';
  }
  const trackingToken = req.query.token || req.headers['x-tracking-token'];
  if (trackingToken && sos.trackingTokenHash && hashToken(trackingToken) === sos.trackingTokenHash) {
    return 'guest_token';
  }
  throw new AppError('You are not authorized to access this SOS request.', 403);
}

export const createSOS = asyncHandler(async (req, res) => {
  const {
    requesterName,
    contactNumber,
    requesterEmail,
    emergencyType,
    urgency,
    affectedPeople = 1,
    description = '',
    address,
    landmark = '',
    locationSource = 'gps',
    duplicateWarningDismissed = false,
    clientIdempotencyKey,
  } = req.body;

  const requiredItems = parseJsonField(req.body.requiredItems, []);
  const coordinates = parseJsonField(req.body.coordinates, null);

  if (!Array.isArray(requiredItems) || requiredItems.length === 0) {
    throw new AppError('Select at least one required relief item.', 400);
  }

  let lng = 79.4192;
  let lat = 13.6288;
  if (Array.isArray(coordinates) && coordinates.length === 2) {
    lng = Number(coordinates[0]);
    lat = Number(coordinates[1]);
  } else if (req.body.longitude !== undefined && req.body.latitude !== undefined) {
    lng = Number(req.body.longitude);
    lat = Number(req.body.latitude);
  }

  if (Number.isNaN(lng) || Number.isNaN(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
    throw new AppError('Valid coordinates [longitude, latitude] are required.', 400);
  }

  if (clientIdempotencyKey) {
    const existingByIdem = await SOSRequest.findOne({ clientIdempotencyKey });
    if (existingByIdem) {
      return res.status(200).json({
        success: true,
        deduplicated: true,
        sosRequest: existingByIdem,
      });
    }
  }

  // Duplicate warning check within last 20 mins for same phone or nearby active request
  if (!duplicateWarningDismissed && duplicateWarningDismissed !== 'true') {
    const twentyMinsAgo = new Date(Date.now() - 20 * 60 * 1000);
    const possibleDuplicate = await SOSRequest.findOne({
      contactNumber,
      emergencyType,
      status: { $in: ['Requested', 'Assigned', 'En Route'] },
      createdAt: { $gte: twentyMinsAgo },
    }).lean();

    if (possibleDuplicate) {
      return res.status(409).json({
        success: false,
        duplicateWarning: true,
        existingRequestId: possibleDuplicate.requestId,
        message: `A similar active ${emergencyType} request (${possibleDuplicate.requestId}) was recently submitted for this contact. Confirm if you still want to submit a new SOS.`,
      });
    }
  }

  const isGuest = !req.user;
  const rawTrackingToken = isGuest ? generateRandomToken(20) : null;
  const requestId = generateRequestCode();
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : undefined;

  const sos = await SOSRequest.create({
    requestId,
    citizen: req.user?._id || null,
    isGuestRequest: isGuest,
    trackingTokenHash: rawTrackingToken ? hashToken(rawTrackingToken) : undefined,
    requesterName,
    contactNumber,
    requesterEmail: requesterEmail || req.user?.email || undefined,
    emergencyType,
    urgency,
    requiredItems: requiredItems.map((item) => ({
      itemName: item.itemName,
      quantity: Math.max(1, Number(item.quantity) || 1),
      unit: item.unit || 'kits',
    })),
    affectedPeople: Math.max(1, Number(affectedPeople) || 1),
    description,
    location: { type: 'Point', coordinates: [lng, lat] },
    locationSource,
    address,
    landmark,
    imageUrl,
    status: 'Requested',
    priorityScore: computePriorityScore(urgency),
    duplicateWarningDismissed: Boolean(duplicateWarningDismissed),
    clientIdempotencyKey: clientIdempotencyKey || undefined,
  });

  await recordStatusHistory({
    sosRequest: sos._id,
    previousStatus: null,
    newStatus: 'Requested',
    updatedBy: req.user || null,
    remarks: isGuest ? 'Emergency SOS submitted via quick guest flow' : 'Emergency SOS submitted by citizen',
  });

  await logActivity({
    actor: req.user || { role: 'guest', name: requesterName },
    action: 'SOS_CREATED',
    entityType: 'SOSRequest',
    entityId: sos._id,
    details: { requestId: sos.requestId, urgency: sos.urgency, emergencyType: sos.emergencyType },
    ipAddress: req.ip,
  });

  await notifyAdmins({
    type: urgency === 'Critical' ? 'critical_emergency' : 'new_sos',
    title: `${urgency} SOS: ${emergencyType}`,
    message: `${sos.requestId} from ${sos.requesterName} (${sos.affectedPeople} affected) at ${sos.address}.`,
    severity: urgency === 'Critical' ? 'critical' : urgency === 'High' ? 'warning' : 'info',
    relatedSOS: sos._id,
  });

  emitSocketEvent('role:admin', 'sos:created', sos);

  res.status(201).json({
    success: true,
    message: 'Emergency SOS received by Command Center.',
    sosRequest: sos,
    ...(rawTrackingToken ? { trackingToken: rawTrackingToken } : {}),
  });
});

export const listSOS = asyncHandler(async (req, res) => {
  const { status, urgency, emergencyType, search, item } = req.query;
  const query = {};

  if (status && status !== 'All') query.status = status;
  if (urgency && urgency !== 'All') query.urgency = urgency;
  if (emergencyType && emergencyType !== 'All') query.emergencyType = emergencyType;
  if (item && item !== 'All') query['requiredItems.itemName'] = item;
  if (search) {
    const regex = new RegExp(search.trim(), 'i');
    query.$or = [
      { requestId: regex },
      { requesterName: regex },
      { address: regex },
      { landmark: regex },
    ];
  }

  const requests = await SOSRequest.find(query)
    .populate('assignedVolunteer', 'name phone email')
    .populate('currentAssignment')
    .sort({ priorityScore: -1, createdAt: -1 })
    .lean();

  res.json({
    success: true,
    count: requests.length,
    requests,
  });
});

export const getMyRequests = asyncHandler(async (req, res) => {
  const requests = await SOSRequest.find({ citizen: req.user._id })
    .populate('assignedVolunteer', 'name phone')
    .populate('currentAssignment', 'deliveryStatus invitationStatus distanceKm allocatedItems acceptedAt startedAt deliveredAt')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    count: requests.length,
    requests,
  });
});

export const getSOSById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = id.startsWith('SOS-') ? { requestId: id.toUpperCase() } : { _id: id };

  const sos = await SOSRequest.findOne(query)
    .select('+trackingTokenHash')
    .populate('assignedVolunteer', 'name phone')
    .populate({
      path: 'currentAssignment',
      populate: [
        { path: 'distributionCenter', select: 'name address location' },
        { path: 'volunteerProfile', select: 'transportationType skills completedDeliveries location' },
      ],
    });

  const accessLevel = await verifySosAccess(sos, req);
  const timeline = await StatusHistory.find({ sosRequest: sos._id })
    .populate('updatedBy', 'name role')
    .sort({ timestamp: 1 })
    .lean();

  const sanitized = sos.toObject();
  delete sanitized.trackingTokenHash;

  res.json({
    success: true,
    accessLevel,
    sosRequest: sanitized,
    timeline,
  });
});

export const updateSOSStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status: nextStatus, remarks = '' } = req.body;

  const sos = await SOSRequest.findById(id);
  if (!sos) throw new AppError('SOS request not found.', 404);

  assertValidStatusTransition(sos.status, nextStatus);
  const previousStatus = sos.status;
  sos.status = nextStatus;
  if (nextStatus === 'Delivered') sos.deliveredAt = new Date();
  if (nextStatus === 'Cancelled') sos.cancelledAt = new Date();
  await sos.save();

  await recordStatusHistory({
    sosRequest: sos._id,
    assignment: sos.currentAssignment,
    previousStatus,
    newStatus: nextStatus,
    updatedBy: req.user,
    remarks,
  });

  await logActivity({
    actor: req.user,
    action: 'SOS_STATUS_UPDATED',
    entityType: 'SOSRequest',
    entityId: sos._id,
    details: { requestId: sos.requestId, previousStatus, nextStatus, remarks },
    ipAddress: req.ip,
  });

  emitSocketEvent(
    ['role:admin', `sos:${sos._id}`, sos.citizen ? `user:${sos.citizen}` : null, sos.assignedVolunteer ? `user:${sos.assignedVolunteer}` : null],
    'sos:updated',
    { sosRequest: sos }
  );

  res.json({
    success: true,
    sosRequest: sos,
  });
});

export const cancelSOS = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason = 'Cancelled by requester' } = req.body;

  const query = id.startsWith('SOS-') ? { requestId: id.toUpperCase() } : { _id: id };
  const sos = await SOSRequest.findOne(query).select('+trackingTokenHash');
  const accessLevel = await verifySosAccess(sos, req);

  if (!['admin', 'citizen', 'guest_token'].includes(accessLevel)) {
    throw new AppError('Only the requester or an administrator can cancel this SOS.', 403);
  }

  assertValidStatusTransition(sos.status, 'Cancelled');

  const updatedSos = await runWithTransaction(async (session) => {
    const previousStatus = sos.status;
    sos.status = 'Cancelled';
    sos.cancelledAt = new Date();

    if (sos.currentAssignment) {
      const assignment = await Assignment.findById(sos.currentAssignment).session(session || null);
      if (assignment && assignment.isActive) {
        assignment.deliveryStatus = 'cancelled';
        assignment.isActive = false;
        await assignment.save(session ? { session } : {});

        await releaseReservedInventory(
          assignment.allocatedItems,
          {
            sosRequestId: sos._id,
            assignmentId: assignment._id,
            performedBy: req.user?._id || null,
            remarks: `Released due to SOS cancellation: ${reason}`,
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
      }
      sos.currentAssignment = null;
      sos.assignedVolunteer = null;
    }

    await sos.save(session ? { session } : {});

    await recordStatusHistory(
      {
        sosRequest: sos._id,
        previousStatus,
        newStatus: 'Cancelled',
        updatedBy: req.user || null,
        remarks: reason,
      },
      session
    );

    return sos;
  });

  if (sos.assignedVolunteer) {
    await createNotification({
      recipientIds: [sos.assignedVolunteer],
      type: 'system',
      title: `SOS ${sos.requestId} Cancelled`,
      message: `The SOS request ${sos.requestId} has been cancelled (${reason}).`,
      severity: 'info',
      relatedSOS: sos._id,
    });
  }

  emitSocketEvent(['role:admin', `sos:${sos._id}`], 'sos:updated', { sosRequest: updatedSos });

  res.json({
    success: true,
    message: 'SOS request cancelled.',
    sosRequest: updatedSos,
  });
});
