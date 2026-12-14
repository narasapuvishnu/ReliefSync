import { useEffect, useState } from 'react';
import { Award, CheckCircle2, MapPin, Package, ShieldAlert, Truck, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../services/api';
import { UrgencyBadge } from './StatusBadges';

export default function DispatchModal({ sos, volunteers = [], inventory = [], centers = [], onClose, onSuccess }) {
  const [recommendations, setRecommendations] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(true);

  const [selectedVolunteerId, setSelectedVolunteerId] = useState('');
  const [isManualOverride, setIsManualOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [selectedCenterId, setSelectedCenterId] = useState(centers[0]?._id || '');
  const [allocations, setAllocations] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!sos) return;
    setLoadingRecs(true);
    api
      .get(`/volunteers/recommend/${sos._id}`)
      .then((res) => {
        const recs = res.data.recommendations || [];
        setRecommendations(recs);
        if (recs.length > 0) {
          setSelectedVolunteerId(recs[0].volunteerId);
        }
      })
      .catch(() => setRecommendations([]))
      .finally(() => setLoadingRecs(false));

    // Pre-match requested items against available inventory
    const initialAllocs = [];
    for (const reqItem of sos.requiredItems || []) {
      const match = inventory.find(
        (inv) =>
          !inv.isArchived &&
          inv.availableQuantity > 0 &&
          (inv.category === reqItem.itemName || inv.itemName === reqItem.itemName)
      );
      if (match) {
        initialAllocs.push({
          inventoryItem: match._id,
          itemName: match.itemName,
          quantity: Math.min(reqItem.quantity, match.availableQuantity),
          maxAvailable: match.availableQuantity,
          unit: match.unit,
        });
      }
    }
    setAllocations(initialAllocs);
  }, [sos, inventory]);

  if (!sos) return null;

  const availableVerifiedVolunteers = volunteers.filter(
    (v) => v.verificationStatus === 'approved' && v.availability === 'available'
  );

  const addInventoryAllocation = (invId) => {
    if (!invId || allocations.some((a) => a.inventoryItem === invId)) return;
    const item = inventory.find((i) => i._id === invId);
    if (!item || item.availableQuantity <= 0) return;
    setAllocations((prev) => [
      ...prev,
      {
        inventoryItem: item._id,
        itemName: item.itemName,
        quantity: 1,
        maxAvailable: item.availableQuantity,
        unit: item.unit,
      },
    ]);
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    if (!selectedVolunteerId) {
      toast.error('Select a volunteer to dispatch.');
      return;
    }
    if (isManualOverride && !overrideReason.trim()) {
      toast.error('Provide a reason when overriding volunteer recommendations.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/assignments', {
        sosRequestId: sos._id,
        volunteerId: selectedVolunteerId,
        distributionCenterId: selectedCenterId || undefined,
        allocatedItems: allocations.map((a) => ({
          inventoryItem: a.inventoryItem,
          quantity: Number(a.quantity),
        })),
        isManualOverride,
        overrideReason: overrideReason.trim(),
      });
      toast.success(`Dispatched volunteer for ${sos.requestId}!`);
      onSuccess();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Dispatch failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 overflow-y-auto p-4 flex items-start justify-center">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 my-6 overflow-hidden">
        <div className="px-6 py-4 bg-navy text-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800">
                {sos.requestId}
              </span>
              <UrgencyBadge urgency={sos.urgency} />
            </div>
            <h2 className="text-base font-bold mt-1">
              Commander Dispatch · {sos.emergencyType}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleDispatch} className="p-6 space-y-6">
          {/* Incident Summary */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-navy">
                {sos.requesterName} · {sos.affectedPeople} affected
              </p>
              <p className="text-slate-600 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-emergency" /> {sos.address}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(sos.requiredItems || []).map((i, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold"
                >
                  {i.itemName} × {i.quantity}
                </span>
              ))}
            </div>
          </div>

          {/* Step 1: Intelligent Volunteer Matching */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-brand" />
                Top 5 Recommended Volunteers (2dsphere Geospatial Match)
              </h3>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isManualOverride}
                  onChange={(e) => setIsManualOverride(e.target.checked)}
                />
                Manual Override
              </label>
            </div>

            {loadingRecs ? (
              <div className="p-4 text-xs text-slate-500">Scoring nearby verified volunteers...</div>
            ) : !isManualOverride ? (
              recommendations.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    No qualified available volunteers found within service radius. Toggle{' '}
                    <strong>Manual Override</strong> to assign another available responder.
                  </span>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {recommendations.map((rec) => {
                    const selected = selectedVolunteerId === rec.volunteerId;
                    return (
                      <label
                        key={rec.volunteerId}
                        className={`block p-3.5 rounded-xl border cursor-pointer transition ${
                          selected
                            ? 'border-brand bg-blue-50/70 ring-1 ring-brand'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <input
                              type="radio"
                              name="selectedVolunteer"
                              checked={selected}
                              onChange={() => setSelectedVolunteerId(rec.volunteerId)}
                              className="mt-1"
                            />
                            <div>
                              <p className="text-sm font-bold text-navy">{rec.name}</p>
                              <p className="text-xs text-slate-600 mt-0.5">
                                Distance: <strong>{rec.distanceKm} km</strong> · Skills:{' '}
                                {rec.relevantSkills.join(', ')}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                <Truck className="w-3 h-3 inline mr-1" />
                                {rec.transportationType} · {rec.completedDeliveries} deliveries ·{' '}
                                {rec.reason}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-brand text-white text-xs font-extrabold">
                              {rec.matchingScore}/100
                            </span>
                            <span className="block text-[10px] text-emerald-700 font-semibold mt-1">
                              {rec.availability}
                            </span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-3 p-4 rounded-xl bg-amber-50/70 border border-amber-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Available Verified Volunteer
                  </label>
                  <select
                    value={selectedVolunteerId}
                    onChange={(e) => setSelectedVolunteerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Choose Volunteer --</option>
                    {availableVerifiedVolunteers.map((v) => (
                      <option key={v.user._id} value={v.user._id}>
                        {v.user.name} ({v.transportationType}) — {(v.skills || []).join(', ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Override Reason (Recorded in Audit Log) *
                  </label>
                  <input
                    type="text"
                    required={isManualOverride}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="e.g. Volunteer already stationed near sector with medical kit"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Distribution Center & Inventory Reservation */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-brand" />
              Pickup Depot &amp; Atomic Stock Reservation
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pickup Distribution Center
                </label>
                <select
                  value={selectedCenterId}
                  onChange={(e) => setSelectedCenterId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  {centers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Add Relief Stock Item
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    addInventoryAllocation(e.target.value);
                    e.target.value = '';
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option value="">+ Select item to reserve...</option>
                  {inventory
                    .filter((i) => !i.isArchived && i.availableQuantity > 0)
                    .map((i) => (
                      <option key={i._id} value={i._id}>
                        {i.itemName} ({i.availableQuantity} {i.unit} avail @{' '}
                        {i.distributionCenter?.code || 'Hub'})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {allocations.length > 0 && (
              <div className="space-y-2">
                {allocations.map((alloc, idx) => (
                  <div
                    key={alloc.inventoryItem}
                    className="flex items-center justify-between gap-3 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  >
                    <span className="font-semibold text-navy">
                      {alloc.itemName}{' '}
                      <span className="text-slate-400">
                        (max {alloc.maxAvailable} {alloc.unit})
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={alloc.maxAvailable}
                        value={alloc.quantity}
                        onChange={(e) => {
                          const val = Math.min(
                            alloc.maxAvailable,
                            Math.max(1, Number(e.target.value) || 1)
                          );
                          setAllocations((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, quantity: val } : a))
                          );
                        }}
                        className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAllocations((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-emergency font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedVolunteerId}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-60 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Confirming Dispatch...' : 'Confirm Assignment & Reserve Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
