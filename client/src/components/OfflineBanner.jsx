import { RefreshCw, WifiOff, CloudUpload } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';

export default function OfflineBanner({
  isOnline,
  pendingCount = 0,
  lastSyncedAt = null,
  isSyncing = false,
  onRetrySync,
}) {
  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      className={`px-4 py-2.5 border-b text-sm flex flex-wrap items-center justify-between gap-2 ${
        !isOnline
          ? 'bg-amber-50 border-amber-200 text-amber-950'
          : 'bg-blue-50 border-blue-200 text-blue-950'
      }`}
    >
      <div className="flex items-center gap-2.5">
        {!isOnline ? (
          <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
        ) : (
          <CloudUpload className="w-4 h-4 text-blue-700 shrink-0" />
        )}
        <span className="font-medium">
          {!isOnline
            ? 'You are offline. Saved assignments are available. Pending updates will sync when connected.'
            : `${pendingCount} pending offline update(s) ready to synchronize.`}
        </span>
      </div>

      <div className="flex items-center gap-3 text-xs">
        {lastSyncedAt && (
          <span className="text-slate-600">Last synced: {formatDateTime(lastSyncedAt)}</span>
        )}
        {pendingCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-semibold">
            {pendingCount} queued
          </span>
        )}
        {isOnline && onRetrySync && (
          <button
            type="button"
            onClick={onRetrySync}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-brand text-white font-semibold hover:bg-blue-700 disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Retry Sync'}
          </button>
        )}
      </div>
    </div>
  );
}
