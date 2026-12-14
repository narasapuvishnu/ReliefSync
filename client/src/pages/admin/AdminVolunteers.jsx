import { useState } from 'react';
import { CheckCircle, Search, ShieldOff, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { AvailabilityBadge, VerificationBadge } from '../../components/StatusBadges';

export default function AdminVolunteers({ volunteers = [], onRefresh }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [processingId, setProcessingId] = useState(null);

  const pendingList = volunteers.filter((v) => v.verificationStatus === 'pending');

  const filtered = volunteers.filter((v) => {
    if (statusFilter !== 'All' && v.verificationStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        v.user?.name?.toLowerCase().includes(q) ||
        v.user?.email?.toLowerCase().includes(q) ||
        v.user?.city?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleVerify = async (profileId, status) => {
    setProcessingId(profileId);
    try {
      await api.patch(`/volunteers/${profileId}/verify`, { status });
      toast.success(`Volunteer marked as ${status}.`);
      onRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Pending Approval Queue */}
      {pendingList.length > 0 && (
        <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-950">
            Pending Volunteer Approvals ({pendingList.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingList.map((v) => (
              <div
                key={v._id}
                className="bg-white rounded-xl border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="text-xs space-y-1">
                  <p className="font-bold text-navy text-sm">{v.user?.name}</p>
                  <p className="text-slate-600">
                    {v.user?.phone} · {v.user?.city} · {v.transportationType}
                  </p>
                  <p className="text-slate-500">Skills: {(v.skills || []).join(', ')}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={processingId === v._id}
                    onClick={() => handleVerify(v._id, 'approved')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-success text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={processingId === v._id}
                    onClick={() => handleVerify(v._id, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-emergency border border-red-200 text-xs font-bold hover:bg-red-100"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search volunteer by name, email, or city..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
        >
          <option value="All">All Verification Statuses</option>
          <option value="approved">Verified</option>
          <option value="pending">Pending</option>
          <option value="suspended">Suspended</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Volunteer Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">Volunteer</th>
              <th className="px-4 py-3">Skills &amp; Vehicle</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">Availability</th>
              <th className="px-4 py-3">Deliveries / Reliability</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((v) => (
              <tr key={v._id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-bold text-navy">{v.user?.name}</p>
                  <p className="text-slate-500">{v.user?.phone}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="text-slate-700">{(v.skills || []).join(', ')}</p>
                  <p className="text-[11px] text-slate-400">{v.transportationType}</p>
                </td>
                <td className="px-4 py-3">
                  <VerificationBadge status={v.verificationStatus} />
                </td>
                <td className="px-4 py-3">
                  <AvailabilityBadge availability={v.availability} />
                </td>
                <td className="px-4 py-3 font-semibold text-navy">
                  {v.completedDeliveries} done · {v.reliabilityScore}%
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  {v.verificationStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleVerify(v._id, 'approved')}
                      className="text-success font-bold hover:underline"
                    >
                      Approve
                    </button>
                  )}
                  {v.verificationStatus === 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleVerify(v._id, 'suspended')}
                      className="inline-flex items-center gap-1 text-emergency font-bold hover:underline"
                    >
                      <ShieldOff className="w-3.5 h-3.5" /> Suspend
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
