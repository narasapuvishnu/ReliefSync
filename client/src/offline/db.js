import Dexie from 'dexie';

export const offlineDb = new Dexie('ReliefSyncOfflineDB');

offlineDb.version(1).stores({
  cachedTasks: 'id, userId, deliveryStatus, updatedAt',
  syncQueue: '++localId, idempotencyKey, userId, operationType, status, createdAt',
  offlineMeta: 'key',
  guestTracking: 'requestId, createdAt',
});

export async function cacheVolunteerTasks(userId, assignments) {
  if (!userId || !Array.isArray(assignments)) return;
  const now = new Date().toISOString();

  await offlineDb.transaction('rw', offlineDb.cachedTasks, offlineDb.offlineMeta, async () => {
    await offlineDb.cachedTasks.where('userId').equals(String(userId)).delete();
    const minimal = assignments.map((a) => ({
      id: String(a._id),
      userId: String(userId),
      deliveryStatus: a.deliveryStatus,
      invitationStatus: a.invitationStatus,
      isActive: a.isActive,
      distanceKm: a.distanceKm,
      matchScore: a.matchScore,
      allocatedItems: a.allocatedItems || [],
      distributionCenter: a.distributionCenter
        ? {
            name: a.distributionCenter.name,
            address: a.distributionCenter.address,
            location: a.distributionCenter.location,
            contactPhone: a.distributionCenter.contactPhone,
          }
        : null,
      sosRequest: a.sosRequest
        ? {
            _id: a.sosRequest._id,
            requestId: a.sosRequest.requestId,
            requesterName: a.sosRequest.requesterName,
            contactNumber: a.sosRequest.contactNumber,
            emergencyType: a.sosRequest.emergencyType,
            urgency: a.sosRequest.urgency,
            status: a.sosRequest.status,
            address: a.sosRequest.address,
            landmark: a.sosRequest.landmark,
            location: a.sosRequest.location,
            affectedPeople: a.sosRequest.affectedPeople,
            requiredItems: a.sosRequest.requiredItems,
            description: a.sosRequest.description,
          }
        : null,
      createdAt: a.createdAt,
      acceptedAt: a.acceptedAt,
      startedAt: a.startedAt,
      deliveredAt: a.deliveredAt,
      updatedAt: now,
    }));
    if (minimal.length > 0) {
      await offlineDb.cachedTasks.bulkPut(minimal);
    }
    await offlineDb.offlineMeta.put({ key: `lastSynced_${userId}`, value: now });
  });
}

export async function getCachedVolunteerTasks(userId) {
  if (!userId) return [];
  return offlineDb.cachedTasks.where('userId').equals(String(userId)).toArray();
}

export async function getLastSyncTimestamp(userId) {
  if (!userId) return null;
  const row = await offlineDb.offlineMeta.get(`lastSynced_${userId}`);
  return row?.value || null;
}

export async function clearUserOfflineData(userId = null) {
  if (userId) {
    await offlineDb.cachedTasks.where('userId').equals(String(userId)).delete();
    await offlineDb.syncQueue.where('userId').equals(String(userId)).delete();
    await offlineDb.offlineMeta.delete(`lastSynced_${userId}`);
  } else {
    await offlineDb.cachedTasks.clear();
    await offlineDb.syncQueue.clear();
    await offlineDb.offlineMeta.clear();
  }
}
