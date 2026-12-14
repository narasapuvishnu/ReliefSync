import Notification from '../models/Notification.js';
import User from '../models/User.js';

let ioInstance = null;

export function setSocketIO(io) {
  ioInstance = io;
}

export function getSocketIO() {
  return ioInstance;
}

export function emitSocketEvent(rooms, event, payload) {
  if (!ioInstance) return;
  const targetRooms = Array.isArray(rooms) ? rooms : [rooms];
  for (const room of targetRooms) {
    if (room) {
      ioInstance.to(room).emit(event, payload);
    }
  }
}

export async function createNotification({
  recipientIds,
  type,
  title,
  message,
  severity = 'info',
  relatedSOS = null,
  relatedAssignment = null,
}) {
  const uniqueIds = [...new Set((recipientIds || []).map((id) => String(id)).filter(Boolean))];
  if (uniqueIds.length === 0) return [];

  const docs = uniqueIds.map((recipient) => ({
    recipient,
    type,
    title,
    message,
    severity,
    relatedSOS,
    relatedAssignment,
  }));

  const created = await Notification.insertMany(docs);

  if (ioInstance) {
    for (const notif of created) {
      ioInstance.to(`user:${notif.recipient}`).emit('notification:new', notif);
    }
  }

  return created;
}

export async function notifyAdmins({
  type,
  title,
  message,
  severity = 'info',
  relatedSOS = null,
  relatedAssignment = null,
}) {
  const admins = await User.find({ role: 'admin', isSuspended: false }).select('_id').lean();
  const ids = admins.map((a) => a._id);
  return createNotification({
    recipientIds: ids,
    type,
    title,
    message,
    severity,
    relatedSOS,
    relatedAssignment,
  });
}
