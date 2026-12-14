import { CheckCircle2, Clock, Truck, UserCheck, AlertTriangle, XCircle } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';

const PRIMARY_STEPS = [
  { key: 'Requested', label: 'SOS Requested', icon: Clock },
  { key: 'Assigned', label: 'Volunteer Assigned', icon: UserCheck },
  { key: 'En Route', label: 'En Route', icon: Truck },
  { key: 'Delivered', label: 'Delivered & Verified', icon: CheckCircle2 },
];

export default function StatusTimeline({ currentStatus, timeline = [] }) {
  const stepIndex = PRIMARY_STEPS.findIndex((s) => s.key === currentStatus);
  const isException = ['Cancelled', 'Reassignment Required', 'Delivery Issue'].includes(
    currentStatus
  );

  return (
    <div className="space-y-6">
      {/* Horizontal Progress Bar */}
      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {PRIMARY_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const completed = stepIndex >= idx && !isException;
            const isCurrent = step.key === currentStatus;
            return (
              <div
                key={step.key}
                className={`flex items-center gap-2.5 p-2.5 rounded-lg border transition ${
                  isCurrent
                    ? 'bg-blue-50 border-brand text-brand shadow-sm'
                    : completed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{step.label}</p>
                  <p className="text-[11px] opacity-80">
                    {isCurrent ? 'Current' : completed ? 'Completed' : 'Pending'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {isException && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-50 border border-orange-200 text-orange-900 text-xs font-semibold">
            {currentStatus === 'Cancelled' ? (
              <XCircle className="w-4 h-4 text-slate-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-orange-600" />
            )}
            <span>Exception Status: {currentStatus}</span>
          </div>
        )}
      </div>

      {/* Detailed Audit Timeline */}
      {timeline.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Live Status Audit Log
          </h4>
          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4 pl-5">
            {timeline.map((entry, i) => (
              <li key={entry._id || i} className="relative">
                <span className="absolute -left-[25px] top-1 w-3 h-3 rounded-full bg-brand ring-4 ring-white" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-navy">{entry.newStatus}</span>
                  <span className="text-xs text-slate-500">{formatDateTime(entry.timestamp)}</span>
                </div>
                {entry.remarks && <p className="text-xs text-slate-600 mt-0.5">{entry.remarks}</p>}
                {entry.updatedBy?.name && (
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Updated by {entry.updatedBy.name} ({entry.updatedByRole})
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
