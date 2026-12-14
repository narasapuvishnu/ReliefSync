import api from '../services/api';
import { offlineDb } from './db';

export function createIdempotencyKey(prefix = 'op') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOfflineOperation({
  userId,
  operationType,
  targetId,
  payload = {},
}) {
  const idempotencyKey = createIdempotencyKey(operationType);
  const entry = {
    idempotencyKey,
    userId: String(userId),
    operationType,
    targetId: String(targetId || ''),
    payload,
    clientTimestamp: new Date().toISOString(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  await offlineDb.syncQueue.add(entry);

  // Optimistically update local cached task status so volunteer sees immediate offline feedback
  if (targetId) {
    const cached = await offlineDb.cachedTasks.get(String(targetId));
    if (cached) {
      if (operationType === 'accept_assignment') {
        cached.invitationStatus = 'accepted';
        cached.deliveryStatus = 'accepted';
      } else if (operationType === 'start_delivery') {
        cached.deliveryStatus = 'en_route';
        if (cached.sosRequest) cached.sosRequest.status = 'En Route';
      } else if (operationType === 'report_issue') {
        cached.deliveryStatus = 'issue_reported';
      } else if (operationType === 'pending_otp_confirmation') {
        cached.pendingOfflineVerification = true;
      }
      await offlineDb.cachedTasks.put(cached);
    }
  }

  return entry;
}

export async function getPendingSyncCount(userId) {
  if (!userId) return 0;
  return offlineDb.syncQueue
    .where('userId')
    .equals(String(userId))
    .and((item) => item.status === 'pending' || item.status === 'failed')
    .count();
}

export async function getPendingSyncItems(userId) {
  if (!userId) return [];
  return offlineDb.syncQueue
    .where('userId')
    .equals(String(userId))
    .and((item) => item.status !== 'synced')
    .toArray();
}

export async function flushOfflineSyncQueue(userId) {
  if (!userId || !navigator.onLine) {
    return { synced: 0, skipped: true };
  }

  const pending = await offlineDb.syncQueue
    .where('userId')
    .equals(String(userId))
    .and((item) => item.status === 'pending' || item.status === 'failed')
    .toArray();

  if (pending.length === 0) {
    return { synced: 0, results: [] };
  }

  try {
    const { data } = await api.post('/sync', {
      operations: pending.map((op) => ({
        idempotencyKey: op.idempotencyKey,
        operationType: op.operationType,
        targetId: op.targetId,
        payload: op.payload,
        clientTimestamp: op.clientTimestamp,
      })),
    });

    const resultMap = new Map((data.results || []).map((r) => [r.idempotencyKey, r]));

    for (const item of pending) {
      const res = resultMap.get(item.idempotencyKey);
      if (!res) continue;

      if (res.status === 'applied' || res.status === 'queued_for_verification') {
        await offlineDb.syncQueue.update(item.localId, {
          status: res.status === 'queued_for_verification' ? 'requires_otp' : 'synced',
          serverMessage: res.message,
        });
      } else {
        await offlineDb.syncQueue.update(item.localId, {
          status: 'conflict',
          serverMessage: res.message,
        });
      }
    }

    await offlineDb.offlineMeta.put({
      key: `lastSynced_${userId}`,
      value: data.syncedAt || new Date().toISOString(),
    });

    return { synced: pending.length, results: data.results };
  } catch (err) {
    for (const item of pending) {
      await offlineDb.syncQueue.update(item.localId, {
        status: 'failed',
        serverMessage: err.message,
      });
    }
    throw err;
  }
}
