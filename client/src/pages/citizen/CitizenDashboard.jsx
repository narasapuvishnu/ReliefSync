import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  Bell,
  Clock,
  ExternalLink,
  History,
  LogOut,
  User,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import Logo from '../../components/Logo';
import NotificationBell from '../../components/NotificationBell';
import SOSRequestForm from '../../components/SOSRequestForm';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadges';
import { formatDateTime } from '../../utils/formatters';

export default function CitizenDashboard() {
  const { user, logout, updateUserState } = useAuth();
  const { socket, notifications, markAsRead, markAllAsRead } = useSocket();

  const [tab, setTab] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sosOpen, setSosOpen] = useState(false);

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    city: user?.city || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const fetchRequests = useCallback(async () => {
    try {
      const { data } = await api.get('/sos/my-requests');
      setRequests(data.requests || []);
    } catch {
      toast.error('Failed to load your SOS requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => fetchRequests();
    socket.on('sos:updated', onUpdate);
    socket.on('assignment:created', onUpdate);
    return () => {
      socket.off('sos:updated', onUpdate);
      socket.off('assignment:created', onUpdate);
    };
  }, [socket, fetchRequests]);

  const activeRequests = requests.filter(
    (r) => !['Delivered', 'Cancelled'].includes(r.status)
  );
  const completedRequests = requests.filter((r) =>
    ['Delivered', 'Cancelled'].includes(r.status)
  );

  const saveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await api.patch('/auth/profile', profileForm);
      updateUserState(data.user);
      toast.success('Profile saved.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface pb-20 md:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/">
          <Logo size="sm" />
        </Link>
        <div className="hidden md:flex items-center gap-2">
          {[
            { id: 'requests', label: 'My Requests' },
            { id: 'history', label: 'History' },
            { id: 'notifications', label: 'Notifications' },
            { id: 'profile', label: 'Profile' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-navy text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <NotificationBell onViewAll={() => setTab('notifications')} />
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
        {/* Prominent SOS Action Banner */}
        <div className="bg-navy text-white rounded-2xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-300">
              Citizen Emergency Portal
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
              Welcome, {user?.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              {activeRequests.length} active emergency request(s) · {completedRequests.length}{' '}
              completed/closed
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-emergency hover:bg-red-700 text-white font-extrabold text-sm shadow-lg transition shrink-0"
          >
            <AlertOctagon className="w-5 h-5" />
            TRIGGER EMERGENCY SOS
          </button>
        </div>

        {tab === 'requests' && (
          <section className="space-y-4">
            <h2 className="text-base font-bold text-navy flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand" />
              Active SOS Requests ({activeRequests.length})
            </h2>

            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse h-32" />
            ) : activeRequests.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No active SOS requests. Use the red SOS button above if you need emergency relief.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeRequests.map((req) => (
                  <div
                    key={req._id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-navy bg-slate-100 px-2.5 py-1 rounded-lg">
                        {req.requestId}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <UrgencyBadge urgency={req.urgency} />
                        <StatusBadge status={req.status} />
                      </div>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-navy">{req.emergencyType}</h3>
                      <p className="text-xs text-slate-600 mt-0.5">{req.address}</p>
                    </div>
                    {req.assignedVolunteer && (
                      <div className="text-xs bg-blue-50 text-blue-900 px-3 py-2 rounded-xl">
                        Volunteer: <strong>{req.assignedVolunteer.name}</strong> (
                        {req.assignedVolunteer.phone})
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <span className="text-slate-400">{formatDateTime(req.createdAt)}</span>
                      <Link
                        to={`/track/${req.requestId}`}
                        className="inline-flex items-center gap-1 font-bold text-brand hover:underline"
                      >
                        Live Tracking &amp; OTP
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'history' && (
          <section className="space-y-4">
            <h2 className="text-base font-bold text-navy flex items-center gap-2">
              <History className="w-4 h-4 text-brand" />
              Completed &amp; Past Requests ({completedRequests.length})
            </h2>
            {completedRequests.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No completed requests yet.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {completedRequests.map((req) => (
                  <div
                    key={req._id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold">{req.requestId}</span>
                        <StatusBadge status={req.status} />
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {req.emergencyType} · {req.address}
                      </p>
                    </div>
                    <Link
                      to={`/track/${req.requestId}`}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      View Timeline
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'notifications' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-navy flex items-center gap-2">
                <Bell className="w-4 h-4 text-brand" /> Notification History
              </h2>
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-xs font-semibold text-brand hover:underline"
              >
                Mark all read
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n._id}
                    onClick={() => !n.isRead && markAsRead(n._id)}
                    className={`py-3 flex items-start justify-between gap-3 cursor-pointer ${
                      n.isRead ? 'opacity-65' : ''
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-navy">{n.title}</p>
                      <p className="text-xs text-slate-600">{n.message}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {tab === 'profile' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl">
            <h2 className="text-base font-bold text-navy flex items-center gap-2 mb-4">
              <User className="w-4 h-4 text-brand" /> Profile Management
            </h2>
            <form onSubmit={saveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={profileForm.city}
                  onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-bold hover:bg-blue-700"
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 grid grid-cols-4 h-14 z-30">
        {[
          { id: 'requests', label: 'Active', icon: Clock },
          { id: 'history', label: 'History', icon: History },
          { id: 'notifications', label: 'Alerts', icon: Bell },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center text-[11px] font-semibold ${
                active ? 'text-brand' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* SOS Form Modal */}
      {sosOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 overflow-y-auto p-4 flex items-start justify-center">
          <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 my-6 overflow-hidden">
            <div className="px-6 py-4 bg-emergency text-white flex items-center justify-between">
              <h2 className="text-base font-bold">Submit Emergency SOS Request</h2>
              <button
                type="button"
                onClick={() => setSosOpen(false)}
                className="p-1.5 rounded-lg hover:bg-red-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <SOSRequestForm
                onCancel={() => setSosOpen(false)}
                onSuccess={() => {
                  setSosOpen(false);
                  fetchRequests();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
