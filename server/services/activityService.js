import ActivityLog from '../models/ActivityLog.js';
import StatusHistory from '../models/StatusHistory.js';

export async function logActivity(
  { actor = null, action, entityType, entityId = null, details = {}, ipAddress = '' },
  session = null
) {
  const actorId =
    actor && typeof actor === 'object' && '_id' in actor
      ? actor._id
      : actor && typeof actor !== 'object'
      ? actor
      : null;

  const doc = {
    actor: actorId,
    actorRole: actor?.role || 'system',
    actorName: actor?.name || 'System',
    action,
    entityType,
    entityId,
    details,
    ipAddress,
  };
  const opts = session ? { session } : {};
  await ActivityLog.create([doc], opts);
}

export async function recordStatusHistory(
  {
    sosRequest,
    assignment = null,
    previousStatus = null,
    newStatus,
    updatedBy = null,
    remarks = '',
  },
  session = null
) {
  const doc = {
    sosRequest,
    assignment,
    previousStatus,
    newStatus,
    updatedBy: updatedBy?._id || updatedBy || null,
    updatedByRole: updatedBy?.role || 'system',
    remarks,
    timestamp: new Date(),
  };
  const opts = session ? { session } : {};
  const [entry] = await StatusHistory.create([doc], opts);
  return entry;
}
