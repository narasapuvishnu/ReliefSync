import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  MapPin,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { connectSocket } from '../../services/socket';
import { offlineDb } from '../../offline/db';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadges';
import StatusTimeline from '../../components/StatusTimeline';
import ConfirmDialog from '../../components/ConfirmDialog';
import Logo from '../../components/Logo';
import { formatDateTime } from '../../utils/formatters';

export default function TrackSOSPage() {
  const { requestId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const [token, setToken] = useState(searchParams.get('token') || '');
  const [sos, setSos] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [otpData, setOtpData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Look up locally saved guest tracking token if not in URL
  useEffect(() => {
    if (!token && requestId) {
      offlineDb.guestTracking
        .get(requestId.toUpperCase())
        .then((row) => {
          if (row?.trackingToken) setToken(row.trackingToken);
        })
        .catch(() => {});
    }
  }, [requestId, token]);

  const fetchTracking = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = token ? { 'x-tracking-token': token } : {};
      const { data } = await api.get(`/sos/${encodeURIComponent(requestId)}`, { headers });
      setSos(data.sosRequest);
      setTimeline(data.timeline || []);

      if (data.sosRequest?.currentAssignment?._id && user?.role !== 'volunteer') {
        try {
          const otpRes = await api.get(
            `/delivery/${data.sosRequest.currentAssignment._id}/recipient-otp`,
            { headers }
          );
          if (otpRes.data?.active) {
            setOtpData({ otp: otpRes.data.otp, expiresAt: otpRes.data.expiresAt });
          } else {
            setOtpData(null);
          }
        } catch {
          // Ignore if viewer is admin or unauthorized for recipient OTP
        }
      }
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          'Unable to load tracking details. Check your tracking link or log in.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [requestId, token, user]);

  useEffect(() => {
    fetchTracking();
  }, [fetchTracking]);

  useEffect(() => {
    if (!sos?._id) return;
    const sock = connectSocket(
      !user && token ? { requestId: sos.requestId, trackingToken: token } : {}
    );
    sock.emit('sos:subscribe', { sosId: sos._id, trackingToken: token || undefined });

    const onUpdated = (payload) => {
      if (payload?.sosRequest?._id === sos._id) {
        fetchTracking();
      }
    };
    const onOtpGenerated = (payload) => {
      if (payload?.requestId === sos.requestId) {
        setOtpData({ otp: payload.otp, expiresAt: payload.expiresAt });
        toast.success('Delivery verification OTP received!');
      }
    };
    const onVerified = (payload) => {
      if (payload?.requestId === sos.requestId) {
        setOtpData(null);
        fetchTracking();
        toast.success('Your relief delivery has been verified and completed!');
      }
    };

    sock.on('sos:updated', onUpdated);
    sock.on('delivery:otp_generated', onOtpGenerated);
    sock.on('delivery:verified', onVerified);

    return () => {
      sock.off('sos:updated', onUpdated);
      sock.off('delivery:otp_generated', onOtpGenerated);
      sock.off('delivery:verified', onVerified);
    };
  }, [sos?._id, sos?.requestId, user, token, fetchTracking]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const headers = token ? { 'x-tracking-token': token } : {};
      await api.patch(
        `/sos/${encodeURIComponent(requestId)}/cancel`,
        { reason: 'Cancelled by requester on tracking page' },
        { headers }
      );
      toast.success('SOS request cancelled.');
      setCancelOpen(false);
      fetchTracking();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface pb-12">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/">
          <Logo size="sm" />
        </Link>
        <Link
          to={user ? `/${user.role}` : '/'}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-navy"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-6 space-y-5">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 animate-pulse space-y-4">
            <div className="h-6 bg-slate-200 rounded w-1/3" />
            <div className="h-24 bg-slate-100 rounded" />
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
            <XCircle className="w-10 h-10 text-emergency mx-auto" />
            <h1 className="text-lg font-bold text-navy">Tracking Access Unavailable</h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">{error}</p>
            <div className="flex justify-center gap-3 pt-2">
              <Link
                to="/login"
                className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold"
              >
                Login to View Request
              </Link>
              <Link
                to="/"
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold"
              >
                Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Top Status Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-navy">
                      {sos.requestId}
                    </span>
                    <UrgencyBadge urgency={sos.urgency} />
                    <StatusBadge status={sos.status} />
                  </div>
                  <h1 className="text-2xl font-extrabold text-navy mt-2">
                    {sos.emergencyType} Relief Request
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Submitted {formatDateTime(sos.createdAt)} · {sos.affectedPeople} person(s)
                    affected
                  </p>
                </div>

                {!['Delivered', 'Cancelled'].includes(sos.status) && (
                  <button
                    type="button"
                    onClick={() => setCancelOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-red-200 text-emergency text-xs font-semibold hover:bg-red-50 transition"
                  >
                    Cancel Request
                  </button>
                )}
              </div>

              {/* Recipient Delivery OTP Banner */}
              {otpData?.otp && sos.status !== 'Delivered' && (
                <div className="p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-400 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-success text-white flex items-center justify-center shrink-0">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                        Delivery Verification OTP
                      </p>
                      <p className="text-xs text-emerald-900 mt-0.5">
                        Share this code with your volunteer <strong>only after</strong> receiving
                        your relief supplies.
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-1">
                        Expires at {formatDateTime(otpData.expiresAt)}
                      </p>
                    </div>
                  </div>
                  <div className="px-5 py-2.5 rounded-xl bg-white border border-emerald-300 text-3xl font-mono font-extrabold tracking-[0.25em] text-navy shadow-sm">
                    {otpData.otp}
                  </div>
                </div>
              )}

              <StatusTimeline currentStatus={sos.status} timeline={timeline} />
            </div>

            {/* Details & Assigned Volunteer */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
                <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                  <Package className="w-4 h-4 text-brand" />
                  Location &amp; Requested Supplies
                </h2>
                <div className="text-xs text-slate-600 space-y-1.5">
                  <p className="flex items-start gap-1.5">
                    <MapPin className="w-4 h-4 text-emergency shrink-0 mt-0.5" />
                    <span>
                      <strong>{sos.address}</strong>
                      {sos.landmark ? ` (${sos.landmark})` : ''}
                    </span>
                  </p>
                  {sos.description && <p className="text-slate-600 pt-1">{sos.description}</p>}
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  {(sos.requiredItems || []).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg"
                    >
                      <span className="font-semibold text-navy">{item.itemName}</span>
                      <span className="text-slate-600">
                        {item.quantity} {item.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
                <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                  <Truck className="w-4 h-4 text-brand" />
                  Assigned Volunteer &amp; Dispatch
                </h2>
                {sos.assignedVolunteer ? (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-100 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-navy">
                          {sos.assignedVolunteer.name}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success">
                          <ShieldCheck className="w-3.5 h-3.5" /> Verified
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" />
                        {sos.assignedVolunteer.phone}
                      </p>
                      {sos.currentAssignment?.distanceKm !== undefined && (
                        <p className="text-xs text-slate-600">
                          Dispatch Distance: ~{sos.currentAssignment.distanceKm} km
                        </p>
                      )}
                    </div>

                    {sos.currentAssignment?.distributionCenter && (
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-navy">Supply Depot: </span>
                        {sos.currentAssignment.distributionCenter.name}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                    Command Center is matching a nearby verified volunteer to your request.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel Emergency SOS?"
        message="Only cancel if help is no longer required or was resolved elsewhere. Reserved supplies will be released back to the depot."
        confirmLabel="Yes, Cancel Request"
        danger
        loading={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}
