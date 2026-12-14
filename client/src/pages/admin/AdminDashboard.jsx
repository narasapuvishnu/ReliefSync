import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  Box,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import Logo from '../../components/Logo';
import NotificationBell from '../../components/NotificationBell';
import CommandMap from '../../components/CommandMap';
import DispatchModal from '../../components/DispatchModal';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadges';
import AdminInventory from './AdminInventory';
import AdminVolunteers from './AdminVolunteers';
import AdminAnalytics from './AdminAnalytics';
import { formatDateTime, formatTimeAgo } from '../../utils/formatters';

const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'map', label: 'Live Command Map', icon: MapIcon },
  { id: 'sos', label: 'SOS Requests', icon: AlertOctagon },
  { id: 'volunteers', label: 'Volunteers', icon: Users },
  { id: 'dispatch', label: 'Dispatch Management', icon: Send },
  { id: 'inventory', label: 'Relief Inventory', icon: Box },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'logs', label: 'Activity Logs', icon: ClipboardList },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function AdminDashboard() {
  const { user, logout, updateUserState } = useAuth();
  const { socket, notifications, markAsRead, markAllAsRead, requestBrowserPermission } =
    useSocket();

  const [activeNav, setActiveNav] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [stats, setStats] = useState(null);
  const [sosList, setSosList] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [centers, setCenters] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [dispatchSOS, setDispatchSOS] = useState(null);
  const [exceptionModal, setExceptionModal] = useState(null);
  const [exceptionReason, setExceptionReason] = useState('');
  const [sosSearch, setSosSearch] = useState('');
  const [sosStatusFilter, setSosStatusFilter] = useState('All');

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    city: user?.city || '',
  });

  const loadCommandData = useCallback(async () => {
    try {
      const [statsRes, sosRes, volRes, invRes, logsRes] = await Promise.all([
        api.get('/analytics/dashboard'),
        api.get('/sos'),
        api.get('/volunteers'),
        api.get('/inventory'),
        api.get('/analytics/activity-logs?limit=60'),
      ]);
      setStats(statsRes.data.stats);
      setSosList(sosRes.data.requests || []);
      setVolunteers(volRes.data.volunteers || []);
      setInventory(invRes.data.items || []);
      setCenters(invRes.data.centers || []);
      setActivityLogs(logsRes.data.logs || []);
    } catch {
      toast.error('Failed to sync command center data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCommandData();
  }, [loadCommandData]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadCommandData();
    socket.on('sos:created', refresh);
    socket.on('sos:updated', refresh);
    socket.on('assignment:created', refresh);
    socket.on('assignment:updated', refresh);
    socket.on('volunteer:updated', refresh);
    socket.on('volunteer:location', refresh);
    socket.on('inventory:updated', refresh);
    socket.on('delivery:verified', refresh);

    return () => {
      socket.off('sos:created', refresh);
      socket.off('sos:updated', refresh);
      socket.off('assignment:created', refresh);
      socket.off('assignment:updated', refresh);
      socket.off('volunteer:updated', refresh);
      socket.off('volunteer:location', refresh);
      socket.off('inventory:updated', refresh);
      socket.off('delivery:verified', refresh);
    };
  }, [socket, loadCommandData]);

  const fetchRecommendations = async (requestId) => {
    const { data } = await api.get(`/volunteers/recommend/${requestId}`);
    return data.recommendations || [];
  };

  const handleReassign = async (assignmentId) => {
    try {
      await api.patch(`/assignments/${assignmentId}/reassign`, {
        reason: 'Commander triggered reassignment',
      });
      toast.success('Assignment released for reassignment.');
      loadCommandData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleExceptionComplete = async (e) => {
    e.preventDefault();
    if (!exceptionModal) return;
    try {
      await api.post(`/delivery/${exceptionModal._id}/commander-exception`, {
        reason: exceptionReason.trim(),
      });
      toast.success('Delivery verified via audited commander exception.');
      setExceptionModal(null);
      setExceptionReason('');
      loadCommandData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const filteredSOS = sosList.filter((r) => {
    if (sosStatusFilter !== 'All' && r.status !== sosStatusFilter) return false;
    if (sosSearch.trim()) {
      const q = sosSearch.trim().toLowerCase();
      return (
        r.requestId?.toLowerCase().includes(q) ||
        r.requesterName?.toLowerCase().includes(q) ||
        r.address?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingDispatchQueue = sosList.filter((r) =>
    ['Requested', 'Reassignment Required', 'Delivery Issue'].includes(r.status)
  );
  const activeDispatches = sosList.filter(
    (r) => r.currentAssignment && ['Assigned', 'En Route', 'Delivery Issue'].includes(r.status)
  );

  return (
    <div className="min-h-screen bg-surface flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-navy text-slate-200 flex flex-col transform transition-transform lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <Link to="/">
            <Logo light size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-red-300 hover:bg-red-950/50 transition"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-navy">
                {SIDEBAR_ITEMS.find((i) => i.id === activeNav)?.label || 'Command Center'}
              </h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Incident Commander: {user?.name} · Real-Time Operations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadCommandData}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <NotificationBell onViewAll={() => setActiveNav('notifications')} />
          </div>
        </header>

        <main className="p-4 sm:p-6 space-y-6">
          {/* 1. OVERVIEW */}
          {activeNav === 'overview' && (
            <>
              {/* 10 Real-DB KPIs */}
              {loading || !stats ? (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
                  {[
                    { label: 'Total SOS Requests', value: stats.totalSOS, accent: 'text-navy' },
                    {
                      label: 'Critical Emergencies',
                      value: stats.criticalEmergencies,
                      accent: 'text-emergency',
                    },
                    {
                      label: 'Pending Dispatch',
                      value: stats.pendingRequests,
                      accent: 'text-warning',
                    },
                    {
                      label: 'Verified Volunteers',
                      value: stats.activeVolunteers,
                      accent: 'text-brand',
                    },
                    {
                      label: 'Available Now',
                      value: stats.availableVolunteers,
                      accent: 'text-success',
                    },
                    {
                      label: 'Ongoing Deliveries',
                      value: stats.ongoingDeliveries,
                      accent: 'text-brand',
                    },
                    {
                      label: 'Completed Deliveries',
                      value: stats.completedDeliveries,
                      accent: 'text-success',
                    },
                    {
                      label: 'Available Relief Kits',
                      value: stats.availableReliefKits,
                      accent: 'text-navy',
                    },
                    {
                      label: 'Avg Response Time',
                      value: `${stats.avgResponseMinutes} min`,
                      accent: 'text-navy',
                    },
                    {
                      label: 'Completion Rate',
                      value: `${stats.deliveryCompletionRate}%`,
                      accent: 'text-success',
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"
                    >
                      <p className="text-[11px] font-semibold text-slate-500">{kpi.label}</p>
                      <p className={`text-2xl font-extrabold mt-1 ${kpi.accent}`}>{kpi.value}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Priority Dispatch Queue & Live Mini Map Link */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emergency" />
                      Priority Dispatch Queue ({pendingDispatchQueue.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveNav('map')}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      Open Live Map →
                    </button>
                  </div>

                  {pendingDispatchQueue.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      All active SOS requests are currently assigned.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {pendingDispatchQueue.slice(0, 8).map((sos) => (
                        <div
                          key={sos._id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold">{sos.requestId}</span>
                              <UrgencyBadge urgency={sos.urgency} />
                              <StatusBadge status={sos.status} />
                            </div>
                            <p className="text-xs text-slate-600">
                              <strong>{sos.emergencyType}</strong> · {sos.address} ·{' '}
                              {sos.affectedPeople} affected ({formatTimeAgo(sos.createdAt)})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDispatchSOS(sos)}
                            className="px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700 transition"
                          >
                            Match &amp; Dispatch
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Low Stock & Pending Approvals Snapshot */}
                <div className="lg:col-span-4 space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <h3 className="text-sm font-bold text-navy">Low-Stock Alerts</h3>
                    {inventory.filter((i) => i.availableQuantity <= i.minimumThreshold).length ===
                    0 ? (
                      <p className="text-xs text-slate-500">All relief stock levels healthy.</p>
                    ) : (
                      <div className="space-y-2">
                        {inventory
                          .filter((i) => i.availableQuantity <= i.minimumThreshold)
                          .slice(0, 5)
                          .map((i) => (
                            <div
                              key={i._id}
                              className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs flex items-center justify-between"
                            >
                              <span className="font-semibold text-red-900">{i.itemName}</span>
                              <span className="font-bold text-emergency">
                                {i.availableQuantity} {i.unit}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-sm">
                    <h3 className="text-sm font-bold text-navy">Pending Volunteer Verifications</h3>
                    <p className="text-2xl font-extrabold text-warning">
                      {volunteers.filter((v) => v.verificationStatus === 'pending').length}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveNav('volunteers')}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      Review Applications →
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 2. LIVE COMMAND MAP */}
          {activeNav === 'map' && (
            <CommandMap
              requests={sosList}
              volunteers={volunteers}
              centers={centers}
              inventory={inventory}
              onOpenDispatch={(sos) => setDispatchSOS(sos)}
              onFetchRecommendations={fetchRecommendations}
            />
          )}

          {/* 3. SOS REQUESTS TABLE */}
          {activeNav === 'sos' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
                <input
                  type="text"
                  value={sosSearch}
                  onChange={(e) => setSosSearch(e.target.value)}
                  placeholder="Filter by Request ID, requester, or address..."
                  className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <select
                  value={sosStatusFilter}
                  onChange={(e) => setSosStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option value="All">All Statuses</option>
                  <option value="Requested">Requested</option>
                  <option value="Assigned">Assigned</option>
                  <option value="En Route">En Route</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Reassignment Required">Reassignment Required</option>
                  <option value="Delivery Issue">Delivery Issue</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Request</th>
                      <th className="px-4 py-3">Requester &amp; Location</th>
                      <th className="px-4 py-3">Urgency</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Volunteer</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSOS.map((sos) => (
                      <tr key={sos._id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <Link
                            to={`/track/${sos.requestId}`}
                            className="font-mono font-bold text-brand hover:underline"
                          >
                            {sos.requestId}
                          </Link>
                          <p className="text-[11px] text-slate-500">{sos.emergencyType}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-navy">{sos.requesterName}</p>
                          <p className="text-slate-500">{sos.address}</p>
                        </td>
                        <td className="px-4 py-3">
                          <UrgencyBadge urgency={sos.urgency} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={sos.status} />
                        </td>
                        <td className="px-4 py-3">
                          {sos.assignedVolunteer?.name || (
                            <span className="text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          {['Requested', 'Reassignment Required', 'Delivery Issue'].includes(
                            sos.status
                          ) && (
                            <button
                              type="button"
                              onClick={() => setDispatchSOS(sos)}
                              className="px-3 py-1 rounded-lg bg-brand text-white font-bold hover:bg-blue-700"
                            >
                              Dispatch
                            </button>
                          )}
                          <Link
                            to={`/track/${sos.requestId}`}
                            className="text-slate-600 font-semibold hover:underline"
                          >
                            Timeline
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. VOLUNTEERS */}
          {activeNav === 'volunteers' && (
            <AdminVolunteers volunteers={volunteers} onRefresh={loadCommandData} />
          )}

          {/* 5. DISPATCH MANAGEMENT */}
          {activeNav === 'dispatch' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                  <Truck className="w-4 h-4 text-brand" />
                  Ongoing Dispatches &amp; Commander Exception Controls ({activeDispatches.length})
                </h2>
                {activeDispatches.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No active dispatches in progress.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {activeDispatches.map((sos) => (
                      <div
                        key={sos._id}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold">{sos.requestId}</span>
                            <UrgencyBadge urgency={sos.urgency} />
                            <StatusBadge status={sos.status} />
                          </div>
                          <p className="text-xs text-slate-600">
                            Volunteer: <strong>{sos.assignedVolunteer?.name}</strong> ·{' '}
                            {sos.address}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleReassign(sos.currentAssignment._id)}
                            className="px-3 py-1.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs font-bold hover:bg-orange-100"
                          >
                            Release / Reassign
                          </button>
                          <button
                            type="button"
                            onClick={() => setExceptionModal(sos.currentAssignment)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-navy text-white text-xs font-bold hover:bg-slate-800"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Commander OTP Exception
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. RELIEF INVENTORY */}
          {activeNav === 'inventory' && <AdminInventory onInventoryChanged={loadCommandData} />}

          {/* 7. ANALYTICS */}
          {activeNav === 'analytics' && <AdminAnalytics />}

          {/* 8. NOTIFICATIONS */}
          {activeNav === 'notifications' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-navy">Command Notification Center</h2>
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="text-xs font-bold text-brand hover:underline"
                >
                  Mark all as read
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
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 9. ACTIVITY LOGS */}
          {activeNav === 'logs' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activityLogs.map((log) => (
                    <tr key={log._id}>
                      <td className="px-4 py-2.5 text-slate-500">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-navy">
                        {log.actorName} ({log.actorRole})
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-brand">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5">{log.entityType}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {JSON.stringify(log.details || {})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 10. SETTINGS */}
          {activeNav === 'settings' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl space-y-5">
              <h2 className="text-base font-bold text-navy">Commander Settings</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const { data } = await api.patch('/auth/profile', profileForm);
                    updateUserState(data.user);
                    toast.success('Commander profile updated.');
                  } catch (err) {
                    toast.error(getErrorMessage(err));
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="block font-semibold mb-1">Name</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-brand text-white font-bold hover:bg-blue-700"
                >
                  Save Profile
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={requestBrowserPermission}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  Enable Browser Desktop Notifications
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Dispatch Modal */}
      {dispatchSOS && (
        <DispatchModal
          sos={dispatchSOS}
          volunteers={volunteers}
          inventory={inventory}
          centers={centers}
          onClose={() => setDispatchSOS(null)}
          onSuccess={() => {
            setDispatchSOS(null);
            loadCommandData();
          }}
        />
      )}

      {/* Commander Audited Exception Verification Modal */}
      {exceptionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-navy">
              Commander-Assisted Delivery Exception
            </h3>
            <p className="text-xs text-slate-600">
              Use only when the recipient cannot access an OTP (e.g., damaged phone or unconscious
              patient). This action is permanently recorded in the audit log.
            </p>
            <form onSubmit={handleExceptionComplete} className="space-y-3">
              <textarea
                rows={3}
                required
                minLength={5}
                value={exceptionReason}
                onChange={(e) => setExceptionReason(e.target.value)}
                placeholder="Enter verified handoff details (e.g. Verified with Ward Officer + photo confirmation)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExceptionModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-navy text-white text-xs font-bold hover:bg-slate-800"
                >
                  Confirm &amp; Deduct Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
