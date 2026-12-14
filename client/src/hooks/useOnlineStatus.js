import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { getLastSyncTimestamp } from '../offline/db';
import { flushOfflineSyncQueue, getPendingSyncCount } from '../offline/syncEngine';

export function useOnlineStatus(onSyncComplete = null) {
  const { user } = useAuth();
  const userId = user?._id || user?.id;
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshMeta = useCallback(async () => {
    if (!userId) return;
    const [count, ts] = await Promise.all([
      getPendingSyncCount(userId),
      getLastSyncTimestamp(userId),
    ]);
    setPendingCount(count);
    setLastSyncedAt(ts);
  }, [userId]);

  const syncNow = useCallback(async () => {
    if (!userId || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const res = await flushOfflineSyncQueue(userId);
      await refreshMeta();
      if (res.synced > 0) {
        const otpQueued = (res.results || []).some(
          (r) => r.status === 'queued_for_verification'
        );
        if (otpQueued) {
          toast('Pending OTP confirmation requires online verification with the recipient.', {
            duration: 5000,
          });
        } else {
          toast.success(`Synced ${res.synced} offline update(s) to server.`);
        }
        if (onSyncComplete) onSyncComplete(res);
      }
    } catch {
      toast.error('Synchronization failed. Tap Retry Sync when connection stabilizes.');
    } finally {
      setIsSyncing(false);
    }
  }, [userId, refreshMeta, onSyncComplete]);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  return {
    isOnline,
    pendingCount,
    lastSyncedAt,
    isSyncing,
    syncNow,
    refreshMeta,
  };
}
