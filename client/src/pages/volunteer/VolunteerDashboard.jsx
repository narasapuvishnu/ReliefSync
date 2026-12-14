import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  History,
  KeyRound,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Package,
  Phone,
  Power,
  RefreshCw,
  Truck,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { cacheVolunteerTasks, getCachedVolunteerTasks } from '../../offline/db';
import { enqueueOfflineOperation } from '../../offline/syncEngine';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import Logo from '../../components/Logo';
import NotificationBell from '../../components/NotificationBell';
import OfflineBanner from '../../components/OfflineBanner';
import {
  AvailabilityBadge,
  StatusBadge,
  UrgencyBadge,
  VerificationBadge,
} from '../../components/StatusBadges';
import {
  formatDateTime,
  formatTimeAgo,
  getGoogleMapsDirectionsUrl,
} from '../../utils/formatters';
import { TRANSPORTATION_OPTIONS, VOLUNTEER_SKILLS } from '../../utils/constants';

export default function VolunteerDashboard() {
  const { user, logout, refreshUser, updateUserState } = useAuth();
  const { socket, notifications, markAsRead, markAllAsRead } = useSocket();
  const userId = user?._id || user?.id;
  const profile = user?.volunteerProfile;

  const [tab, setTab] = useState('tasks');
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineReason, setDeclineReason] = useState('');

  const [issueTarget, setIssueTarget] = useState(null);
  const [issueReason, setIssueReason] = useState('');

  const [detailTarget, setDetailTarget] = useState(null);

  const [otpTarget, setOtpTarget] = useState(null);
  const [otpValue, setOtpValue] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    city: user?.city || '',
    transportationType: profile?.transportationType || 'two_wheeler',
    skills: profile?.skills || ['General Assistance'],
  });

  const loadTasks = useCallback(async () => {
    if (!userId) return;
    if (!navigator.onLine) {
      const cached = await getCachedVolunteerTasks(userId);
      setTasks(cached);
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get('/assignments/my-tasks');
      const list = data.assignments || [];
      setTasks(list);
      await cacheVolunteerTasks(userId, list);
    } catch {
      const cached = await getCachedVolunteerTasks(userId);
      setTasks(cached);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const { isOnline, pendingCount, lastSyncedAt, isSyncing, syncNow, refreshMeta } =
    useOnlineStatus(() => loadTasks());

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => {
      loadTasks();
      refreshUser();
    };
    socket.on('assignment:created', onRefresh);
    socket.on('assignment:updated', onRefresh);
    socket.on('sos:updated', onRefresh);
    return () => {
      socket.off('assignment:created', onRefresh);
      socket.off('assignment:updated', onRefresh);
      socket.off('sos:updated', onRefresh);
    };
  }, [socket, loadTasks, refreshUser]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const toggleAvailability = async () => {
    if (!isOnline) {
      toast.error('Availability status requires an internet connection.');
      return;
    }
    const next = profile?.availability === 'available' ? 'offline' : 'available';
    try {
      await api.patch('/volunteers/availability', { availability: next });
      await refreshUser();
      toast.success(`You are now ${next}.`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const shareLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await api.patch('/volunteers/location', {
            locationConsent: true,
            coordinates: [
              Number(pos.coords.longitude.toFixed(5)),
              Number(pos.coords.latitude.toFixed(5)),
            ],
          });
          toast.success('Field GPS coordinates updated.');
          refreshUser();
        } catch (err) {
          toast.error(getErrorMessage(err));
        }
      },
      () => toast.error('Unable to obtain GPS fix.')
    );
  };

  const handleAccept = async (task) => {
    const taskId = task._id || task.id;
    if (!isOnline) {
      await enqueueOfflineOperation({
        userId,
        operationType: 'accept_assignment',
        targetId: taskId,
      });
      await refreshMeta();
      await loadTasks();
      toast('Saved offline: Acceptance queued for synchronization.');
      return;
    }

    try {
      await api.patch(`/assignments/${taskId}/accept`);
      toast.success('Assignment accepted!');
      loadTasks();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleDeclineSubmit = async (e) => {
    e.preventDefault();
    if (!declineTarget) return;
    const taskId = declineTarget._id || declineTarget.id;
    if (!isOnline) {
      toast.error('Declining an assignment requires internet so Command Center can reassign.');
      return;
    }
    try {
      await api.patch(`/assignments/${taskId}/decline`, { reason: declineReason.trim() });
      toast.success('Assignment declined and returned to Command Center.');
      setDeclineTarget(null);
      setDeclineReason('');
      loadTasks();
      refreshUser();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleStartDelivery = async (task) => {
    const taskId = task._id || task.id;
    if (!isOnline) {
      await enqueueOfflineOperation({
        userId,
        operationType: 'start_delivery',
        targetId: taskId,
      });
      await refreshMeta();
      await loadTasks();
      toast('Saved offline: En Route status queued for sync.');
      return;
    }

    try {
      await api.patch(`/assignments/${taskId}/start`);
      toast.success('Delivery started! Status set to En Route.');
      loadTasks();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleReportIssue = async (e) => {
    e.preventDefault();
    if (!issueTarget) return;
    const taskId = issueTarget._id || issueTarget.id;
    if (!isOnline) {
      await enqueueOfflineOperation({
        userId,
        operationType: 'report_issue',
        targetId: taskId,
        payload: { reason: issueReason.trim() },
      });
      setIssueTarget(null);
      setIssueReason('');
      await refreshMeta();
      await loadTasks();
      toast('Issue saved offline and queued for sync.');
      return;
    }

    try {
      await api.patch(`/assignments/${taskId}/report-issue`, { reason: issueReason.trim() });
      toast.success('Delivery issue reported to Command Center.');
      setIssueTarget(null);
      setIssueReason('');
      loadTasks();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const openOtpVerification = async (task) => {
    const taskId = task._id || task.id;
    if (!isOnline) {
      await enqueueOfflineOperation({
        userId,
        operationType: 'pending_otp_confirmation',
        targetId: taskId,
        payload: { notedAt: new Date().toISOString() },
      });
      await refreshMeta();
      await loadTasks();
      toast.error(
        'Cannot verify delivery OTP offline. A pending confirmation was queued — reconnect to verify OTP with the recipient.',
        { duration: 6000 }
      );
      return;
    }

    setOtpTarget(task);
    setOtpValue('');
    setOtpSent(false);
    setOtpLoading(true);
    try {
      const { data } = await api.post(`/delivery/${taskId}/generate-otp`);
      setOtpSent(true);
      setCooldown(data.cooldownSeconds || 60);
      toast.success('6-digit OTP sent to recipient tracking page & email.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpTarget || cooldown > 0) return;
    const taskId = otpTarget._id || otpTarget.id;
    setOtpLoading(true);
    try {
      const { data } = await api.post(`/delivery/${taskId}/resend-otp`);
      setCooldown(data.cooldownSeconds || 60);
      toast.success('New OTP sent to recipient.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    if (!otpTarget) return;
    const taskId = otpTarget._id || otpTarget.id;
    setOtpLoading(true);
    try {
      await api.post(`/delivery/${taskId}/verify-otp`, { otp: otpValue.trim() });
      toast.success('Delivery verified and completed!');
      setOtpTarget(null);
      setOtpValue('');
      loadTasks();
      refreshUser();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setOtpLoading(false);
    }
  };

  const pendingInvites = tasks.filter(
    (t) => t.isActive !== false && t.invitationStatus === 'pending'
  );
  const activeDeliveries = tasks.filter(
    (t) =>
      t.isActive !== false &&
      t.invitationStatus === 'accepted' &&
      t.deliveryStatus !== 'delivered'
  );
  const completedDeliveries = tasks.filter(
    (t) => t.deliveryStatus === 'delivered' || t.sosRequest?.status === 'Delivered'
  );

  return (
    <div className="min-h-screen bg-surface pb-20 md:pb-8">
      <OfflineBanner
        isOnline={isOnline}
        pendingCount={pendingCount}
        lastSyncedAt={lastSyncedAt}
        isSyncing={isSyncing}
        onRetrySync={syncNow}
      />

      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/">
          <Logo size="sm" />
        </Link>

        <div className="hidden md:flex items-center gap-2">
          {[
            { id: 'tasks', label: 'Assigned Tasks' },
            { id: 'completed', label: 'Completed' },
            { id: 'notifications', label: 'Notifications' },
            { id: 'profile', label: 'Profile' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                tab === item.id ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-100'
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
        {/* Volunteer Field Status Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-navy">{user?.name}</h1>
              <VerificationBadge status={profile?.verificationStatus || 'pending'} />
              <AvailabilityBadge availability={profile?.availability || 'offline'} />
            </div>
            <p className="text-xs text-slate-500">
              {profile?.completedDeliveries || 0} completed deliveries · Reliability{' '}
              {profile?.reliabilityScore || 85}% · Last offline cache:{' '}
              {lastSyncedAt ? formatDateTime(lastSyncedAt) : 'Syncing...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={shareLocation}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <LocateFixed className="w-4 h-4 text-brand" />
              Update GPS
            </button>
            <button
              type="button"
              onClick={toggleAvailability}
              disabled={!isOnline || profile?.verificationStatus !== 'approved'}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white transition disabled:opacity-50 ${
                profile?.availability === 'available'
                  ? 'bg-slate-700 hover:bg-slate-800'
                  : 'bg-success hover:bg-emerald-700'
              }`}
            >
              <Power className="w-4 h-4" />
              {profile?.availability === 'available' ? 'Go Offline' : 'Go Online'}
            </button>
          </div>
        </div>

        {profile?.verificationStatus === 'pending' && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <strong>Verification Pending:</strong> An Incident Commander must approve your
            volunteer profile before you can go online or receive emergency dispatches.
          </div>
        )}

        {/* TASKS TAB */}
        {tab === 'tasks' && (
          <div className="space-y-6">
            {/* Pending Assignment Invitations */}
            {pendingInvites.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-warning flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4" />
                  Pending Assignment Invitations ({pendingInvites.length})
                </h2>
                <div className="grid grid-cols-1 gap-4">
                  {pendingInvites.map((task) => {
                    const sos = task.sosRequest;
                    if (!sos) return null;
                    return (
                      <div
                        key={task._id || task.id}
                        className="bg-white rounded-2xl border-2 border-blue-300 shadow-sm p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-slate-100 px-2.5 py-1 rounded-lg">
                              {sos.requestId}
                            </span>
                            <UrgencyBadge urgency={sos.urgency} />
                            <StatusBadge status={sos.status} />
                          </div>
                          <span className="text-xs text-slate-500">
                            ~{task.distanceKm ?? '—'} km · Assigned {formatTimeAgo(task.createdAt)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1">
                            <p className="font-bold text-navy text-sm">{sos.emergencyType}</p>
                            <p className="text-slate-600">
                              <MapPin className="w-3.5 h-3.5 inline text-emergency mr-1" />
                              Delivery: <strong>{sos.address}</strong>
                            </p>
                            {task.distributionCenter && (
                              <p className="text-slate-600">
                                <Package className="w-3.5 h-3.5 inline text-purple-600 mr-1" />
                                Pickup: {task.distributionCenter.name}
                              </p>
                            )}
                          </div>
                          <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                            <p className="font-bold text-slate-700">Allocated Supplies:</p>
                            {(task.allocatedItems?.length ? task.allocatedItems : sos.requiredItems || []).map(
                              (it, idx) => (
                                <p key={idx} className="text-slate-600">
                                  • {it.itemName}: {it.quantity} {it.unit}
                                </p>
                              )
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => handleAccept(task)}
                            className="px-4 py-2.5 rounded-xl bg-success text-white text-xs font-bold hover:bg-emerald-700 transition"
                          >
                            Accept Assignment
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeclineTarget(task)}
                            className="px-4 py-2.5 rounded-xl border border-red-200 text-emergency text-xs font-bold hover:bg-red-50 transition"
                          >
                            Decline with Reason
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailTarget(task)}
                            className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Active Deliveries */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-navy flex items-center gap-2">
                  <Truck className="w-4 h-4 text-brand" />
                  Active Field Deliveries ({activeDeliveries.length})
                </h2>
                {isOnline && (
                  <button
                    type="button"
                    onClick={loadTasks}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Sync Tasks
                  </button>
                )}
              </div>

              {loading ? (
                <div className="h-36 bg-white rounded-2xl border border-slate-200 animate-pulse" />
              ) : activeDeliveries.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No active deliveries right now. Keep your status Online to receive nearby
                  assignments.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {activeDeliveries.map((task) => {
                    const sos = task.sosRequest;
                    if (!sos) return null;
                    const isEnRoute = task.deliveryStatus === 'en_route';
                    return (
                      <div
                        key={task._id || task.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-slate-100 px-2.5 py-1 rounded-lg">
                              {sos.requestId}
                            </span>
                            <UrgencyBadge urgency={sos.urgency} />
                            <StatusBadge status={sos.status} />
                          </div>
                          <span className="text-xs text-slate-500">
                            ~{task.distanceKm ?? '—'} km
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1">
                            <p className="font-bold text-navy text-sm">
                              {sos.emergencyType} · {sos.requesterName}
                            </p>
                            <p className="text-slate-600">
                              <Phone className="w-3.5 h-3.5 inline mr-1" />
                              {sos.contactNumber}
                            </p>
                            <p className="text-slate-600">
                              <MapPin className="w-3.5 h-3.5 inline text-emergency mr-1" />
                              {sos.address}
                              {sos.landmark ? ` (${sos.landmark})` : ''}
                            </p>
                            {task.distributionCenter && (
                              <p className="text-slate-500">
                                Pickup: {task.distributionCenter.name} (
                                {task.distributionCenter.address})
                              </p>
                            )}
                          </div>
                          <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                            <p className="font-bold text-slate-700">Relief Supplies</p>
                            {(task.allocatedItems?.length ? task.allocatedItems : sos.requiredItems || []).map(
                              (it, idx) => (
                                <p key={idx} className="text-slate-600">
                                  • {it.itemName}: {it.quantity} {it.unit}
                                </p>
                              )
                            )}
                          </div>
                        </div>

                        {task.pendingOfflineVerification && (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                            <WifiOff className="w-4 h-4 shrink-0" />
                            <span>
                              Pending OTP verification queued offline. Connect to internet and tap{' '}
                              <strong>Verify OTP</strong> to finalize delivery.
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100">
                          <a
                            href={getGoogleMapsDirectionsUrl(sos.location?.coordinates)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-navy hover:bg-slate-50"
                          >
                            <Navigation className="w-4 h-4 text-brand" />
                            Navigate
                          </a>

                          {!isEnRoute && (
                            <button
                              type="button"
                              onClick={() => handleStartDelivery(task)}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700"
                            >
                              <Truck className="w-4 h-4" />
                              Start Delivery
                            </button>
                          )}

                          {isEnRoute && (
                            <button
                              type="button"
                              onClick={() => openOtpVerification(task)}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-success text-white text-xs font-bold hover:bg-emerald-700"
                            >
                              <KeyRound className="w-4 h-4" />
                              Verify Delivery (OTP)
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setIssueTarget(task)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs font-bold hover:bg-orange-100"
                          >
                            <AlertTriangle className="w-4 h-4" />
                            Report Issue
                          </button>

                          <button
                            type="button"
                            onClick={() => setDetailTarget(task)}
                            className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* COMPLETED TAB */}
        {tab === 'completed' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-navy flex items-center gap-2">
              <History className="w-4 h-4 text-success" />
              Completed Deliveries ({completedDeliveries.length})
            </h2>
            {completedDeliveries.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No completed deliveries yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {completedDeliveries.map((t) => (
                  <div
                    key={t._id || t.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold mr-2">{t.sosRequest?.requestId}</span>
                      <StatusBadge status="Delivered" />
                      <p className="text-slate-600 mt-1">
                        {t.sosRequest?.emergencyType} · {t.sosRequest?.address}
                      </p>
                    </div>
                    <span className="text-slate-400">{formatDateTime(t.deliveredAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* NOTIFICATIONS TAB */}
        {tab === 'notifications' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-navy">Field Notifications</h2>
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-xs font-bold text-brand hover:underline"
              >
                Mark all read
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {notifications.map((n) => (
                <div
                  key={n._id}
                  onClick={() => !n.isRead && markAsRead(n._id)}
                  className={`py-3 flex items-start justify-between gap-3 cursor-pointer ${
                    n.isRead ? 'opacity-60' : ''
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-navy">{n.title}</p>
                    <p className="text-xs text-slate-600">{n.message}</p>
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* PROFILE TAB */}
        {tab === 'profile' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-4">
            <h2 className="text-base font-bold text-navy">Volunteer Profile &amp; Skills</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const { data } = await api.patch('/auth/profile', profileForm);
                  updateUserState(data.user);
                  toast.success('Volunteer profile updated.');
                } catch (err) {
                  toast.error(getErrorMessage(err));
                }
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Transportation</label>
                  <select
                    value={profileForm.transportationType}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, transportationType: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {TRANSPORTATION_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">City</label>
                  <input
                    type="text"
                    value={profileForm.city}
                    onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-2">Skills</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {VOLUNTEER_SKILLS.map((skill) => {
                    const active = profileForm.skills.includes(skill);
                    return (
                      <button
                        key={skill}
                        type="button"
                        onClick={() =>
                          setProfileForm((prev) => ({
                            ...prev,
                            skills: active
                              ? prev.skills.filter((s) => s !== skill)
                              : [...prev.skills, skill],
                          }))
                        }
                        className={`px-3 py-2 rounded-xl border text-left font-semibold ${
                          active
                            ? 'bg-blue-50 border-brand text-brand'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {skill}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700"
              >
                Save Volunteer Profile
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 grid grid-cols-4 h-14 z-30">
        {[
          { id: 'tasks', label: 'Tasks', icon: Truck },
          { id: 'completed', label: 'Done', icon: History },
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

      {/* OTP Verification Modal */}
      {otpTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-success" />
                Verify Delivery OTP
              </h3>
              <button type="button" onClick={() => setOtpTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {otpSent
                ? `Ask ${otpTarget.sosRequest?.requesterName} for the 6-digit OTP displayed on their ReliefSync tracking screen or email.`
                : 'Generating secure 6-digit verification code for the recipient...'}
            </p>
            <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                pattern="\d{6}"
                required
                value={otpValue}
                onChange={(e) => setOtpValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Enter 6-digit OTP"
                className="w-full text-center text-2xl font-mono font-bold tracking-[0.35em] px-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-success"
              />
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={cooldown > 0 || otpLoading}
                  onClick={handleResendOtp}
                  className="font-semibold text-brand hover:underline disabled:text-slate-400"
                >
                  {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
                </button>
                <span className="text-slate-400">Max 3 attempts · 5m expiry</span>
              </div>
              <button
                type="submit"
                disabled={otpLoading || otpValue.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-success text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                {otpLoading ? 'Verifying...' : 'Confirm & Complete Delivery'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Decline Reason Modal */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-navy">Decline Assignment</h3>
            <form onSubmit={handleDeclineSubmit} className="space-y-3">
              <textarea
                rows={3}
                required
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Specify reason (e.g. Road flooded, vehicle breakdown)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeclineTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emergency text-white text-xs font-bold"
                >
                  Decline Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {issueTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-navy">Report Delivery Issue</h3>
            <form onSubmit={handleReportIssue} className="space-y-3">
              <textarea
                rows={3}
                required
                value={issueReason}
                onChange={(e) => setIssueReason(e.target.value)}
                placeholder="Describe obstruction, recipient unreachable, or support needed..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIssueTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-warning text-white text-xs font-bold"
                >
                  Submit Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Details Modal */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy">
                Task Details · {detailTarget.sosRequest?.requestId}
              </h3>
              <button type="button" onClick={() => setDetailTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-2 text-slate-700">
              <p>
                <strong>Recipient:</strong> {detailTarget.sosRequest?.requesterName} (
                {detailTarget.sosRequest?.contactNumber})
              </p>
              <p>
                <strong>Affected People:</strong> {detailTarget.sosRequest?.affectedPeople}
              </p>
              <p>
                <strong>Address:</strong> {detailTarget.sosRequest?.address}{' '}
                {detailTarget.sosRequest?.landmark ? `· ${detailTarget.sosRequest.landmark}` : ''}
              </p>
              <p>
                <strong>Coordinates:</strong>{' '}
                {detailTarget.sosRequest?.location?.coordinates?.join(', ')}
              </p>
              {detailTarget.sosRequest?.description && (
                <p>
                  <strong>Notes:</strong> {detailTarget.sosRequest.description}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
