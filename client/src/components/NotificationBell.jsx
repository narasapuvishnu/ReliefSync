import { useState } from 'react';
import { Bell, Check, CheckCheck, BellRing } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { formatTimeAgo } from '../utils/formatters';

export default function NotificationBell({ onViewAll }) {
  const { notifications, unreadCount, markAsRead, markAllAsRead, requestBrowserPermission } =
    useSocket();
  const [open, setOpen] = useState(false);

  const severityColors = {
    critical: 'border-l-4 border-l-red-600 bg-red-50/50',
    warning: 'border-l-4 border-l-orange-500 bg-orange-50/40',
    success: 'border-l-4 border-l-emerald-600 bg-emerald-50/40',
    info: 'border-l-4 border-l-blue-600 bg-white',
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        className="relative p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-emergency text-white text-[11px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-40 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-navy">Notifications</h3>
                <p className="text-xs text-slate-500">{unreadCount} unread alerts</p>
              </div>
              <div className="flex items-center gap-2">
                {typeof window !== 'undefined' &&
                  'Notification' in window &&
                  window.Notification.permission === 'default' && (
                    <button
                      type="button"
                      onClick={requestBrowserPermission}
                      title="Enable desktop alerts"
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200 transition"
                    >
                      <BellRing className="w-4 h-4" />
                    </button>
                  )}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No notifications yet. Real-time alerts will appear here.
                </div>
              ) : (
                notifications.slice(0, 12).map((n) => (
                  <div
                    key={n._id}
                    className={`p-3.5 transition ${severityColors[n.severity] || ''} ${
                      n.isRead ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-navy">{n.title}</p>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                        <span className="text-[11px] text-slate-400 mt-1 block">
                          {formatTimeAgo(n.createdAt)}
                        </span>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => markAsRead(n._id)}
                          title="Mark as read"
                          className="p-1 rounded-md hover:bg-slate-200 text-slate-500 shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {onViewAll && (
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onViewAll();
                  }}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  View Full Notification History
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
