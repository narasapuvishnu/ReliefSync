import { STATUS_STYLES, URGENCY_STYLES } from '../utils/constants';

export function UrgencyBadge({ urgency }) {
  const style = URGENCY_STYLES[urgency] || URGENCY_STYLES.Medium;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style.badge}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {urgency}
    </span>
  );
}

export function StatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}
    >
      {status}
    </span>
  );
}

export function VerificationBadge({ status }) {
  const map = {
    approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    pending: 'bg-amber-100 text-amber-800 border-amber-200',
    rejected: 'bg-red-100 text-red-800 border-red-200',
    suspended: 'bg-slate-200 text-slate-700 border-slate-300',
  };
  const labelMap = {
    approved: 'Verified',
    pending: 'Pending Approval',
    rejected: 'Rejected',
    suspended: 'Suspended',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        map[status] || map.pending
      }`}
    >
      {labelMap[status] || status}
    </span>
  );
}

export function AvailabilityBadge({ availability }) {
  const map = {
    available: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    busy: 'bg-blue-100 text-blue-800 border-blue-200',
    offline: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const labels = {
    available: 'Available',
    busy: 'Assigned / Busy',
    offline: 'Offline',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        map[availability] || map.offline
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          availability === 'available'
            ? 'bg-emerald-600'
            : availability === 'busy'
            ? 'bg-blue-600'
            : 'bg-slate-400'
        }`}
      />
      {labels[availability] || availability}
    </span>
  );
}
