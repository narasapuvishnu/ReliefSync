import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Camera, CheckCircle2, Plus, Trash2, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_CENTER, EMERGENCY_TYPES, RELIEF_ITEMS, URGENCY_LEVELS } from '../utils/constants';
import LocationPickerMap from './LocationPickerMap';
import { offlineDb } from '../offline/db';
import { createIdempotencyKey } from '../offline/syncEngine';

export default function SOSRequestForm({ onSuccess, onCancel }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [requesterName, setRequesterName] = useState(user?.name || '');
  const [contactNumber, setContactNumber] = useState(user?.phone || '');
  const [requesterEmail, setRequesterEmail] = useState(user?.email || '');
  const [emergencyType, setEmergencyType] = useState('Flood');
  const [urgency, setUrgency] = useState('Critical');
  const [affectedPeople, setAffectedPeople] = useState(2);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [description, setDescription] = useState('');
  const [coordinates, setCoordinates] = useState([DEFAULT_CENTER.lng, DEFAULT_CENTER.lat]);
  const [locationSource, setLocationSource] = useState('gps');
  const [requiredItems, setRequiredItems] = useState([
    { itemName: 'Drinking Water', quantity: 2, unit: 'cases' },
    { itemName: 'Food Packets', quantity: 4, unit: 'packs' },
  ]);
  const [imageFile, setImageFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateAlert, setDuplicateAlert] = useState(null);
  const [offlineNotice, setOfflineNotice] = useState(false);

  const addItemRow = () => {
    const unused =
      RELIEF_ITEMS.find((r) => !requiredItems.some((s) => s.itemName === r.itemName)) ||
      RELIEF_ITEMS[0];
    setRequiredItems((prev) => [...prev, { ...unused, quantity: 1 }]);
  };

  const updateItemRow = (idx, field, value) => {
    setRequiredItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'itemName') {
          const found = RELIEF_ITEMS.find((r) => r.itemName === value);
          return { ...row, itemName: value, unit: found?.unit || 'kits' };
        }
        return { ...row, [field]: Math.max(1, Number(value) || 1) };
      })
    );
  };

  const removeItemRow = (idx) => {
    if (requiredItems.length <= 1) return;
    setRequiredItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const submitForm = async (dismissDuplicate = false) => {
    if (!requesterName.trim() || !contactNumber.trim() || !address.trim()) {
      toast.error('Please fill in your name, contact number, and address/landmark.');
      return;
    }

    if (!navigator.onLine) {
      setOfflineNotice(true);
      await offlineDb.syncQueue.add({
        idempotencyKey: createIdempotencyKey('sos'),
        userId: String(user?._id || user?.id || 'guest'),
        operationType: 'sos_create',
        targetId: '',
        payload: {
          requesterName,
          contactNumber,
          emergencyType,
          urgency,
          affectedPeople,
          address,
          landmark,
          description,
          coordinates,
          requiredItems,
        },
        clientTimestamp: new Date().toISOString(),
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      toast.error(
        'You are offline. Your SOS draft was saved locally and has NOT reached the Command Center yet.',
        { duration: 6000 }
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('requesterName', requesterName.trim());
      formData.append('contactNumber', contactNumber.trim());
      if (requesterEmail.trim()) formData.append('requesterEmail', requesterEmail.trim());
      formData.append('emergencyType', emergencyType);
      formData.append('urgency', urgency);
      formData.append('affectedPeople', String(affectedPeople));
      formData.append('address', address.trim());
      formData.append('landmark', landmark.trim());
      formData.append('description', description.trim());
      formData.append('locationSource', locationSource);
      formData.append('coordinates', JSON.stringify(coordinates));
      formData.append('requiredItems', JSON.stringify(requiredItems));
      formData.append('clientIdempotencyKey', createIdempotencyKey('sos'));
      if (dismissDuplicate) {
        formData.append('duplicateWarningDismissed', 'true');
      }
      if (imageFile) {
        formData.append('image', imageFile);
      }

      const { data } = await api.post('/sos', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (data.trackingToken) {
        await offlineDb.guestTracking.put({
          requestId: data.sosRequest.requestId,
          trackingToken: data.trackingToken,
          createdAt: new Date().toISOString(),
        });
      }

      toast.success(`SOS ${data.sosRequest.requestId} dispatched to Command Center!`);
      if (onSuccess) {
        onSuccess(data);
      } else {
        const tokenQuery = data.trackingToken
          ? `?token=${encodeURIComponent(data.trackingToken)}`
          : '';
        navigate(`/track/${data.sosRequest.requestId}${tokenQuery}`);
      }
    } catch (err) {
      if (err?.response?.status === 409 && err?.response?.data?.duplicateWarning) {
        setDuplicateAlert(err.response.data);
      } else {
        toast.error(getErrorMessage(err, 'Failed to submit SOS request.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {offlineNotice && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-3">
          <WifiOff className="w-5 h-5 shrink-0 mt-0.5 text-emergency" />
          <div>
            <p className="font-bold">SOS Not Yet Received by Command Center</p>
            <p className="text-xs mt-0.5">
              You are currently offline. Your request cannot reach dispatchers until internet
              connectivity returns. Please call local emergency services if life-threatening.
            </p>
          </div>
        </div>
      )}

      {duplicateAlert && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Possible Duplicate SOS Detected</p>
              <p className="text-xs mt-0.5">{duplicateAlert.message}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setDuplicateAlert(null);
                submitForm(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-warning text-white text-xs font-semibold hover:bg-orange-600"
            >
              Submit New SOS Anyway
            </button>
            <button
              type="button"
              onClick={() => setDuplicateAlert(null)}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Requester Full Name *
          </label>
          <input
            type="text"
            required
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
            placeholder="e.g. Venkatesh Rao"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Contact Phone Number *
          </label>
          <input
            type="tel"
            required
            value={contactNumber}
            onChange={(e) => setContactNumber(e.target.value)}
            placeholder="+91-98480-00000"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Email (Optional, for delivery OTP)
          </label>
          <input
            type="email"
            value={requesterEmail}
            onChange={(e) => setRequesterEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Number of Affected People *
          </label>
          <input
            type="number"
            min={1}
            max={500}
            value={affectedPeople}
            onChange={(e) => setAffectedPeople(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Emergency Type *
          </label>
          <select
            value={emergencyType}
            onChange={(e) => setEmergencyType(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand"
          >
            {EMERGENCY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Urgency Level *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {URGENCY_LEVELS.map((lvl) => {
              const active = urgency === lvl;
              const colorMap = {
                Critical: active
                  ? 'bg-emergency text-white border-emergency'
                  : 'bg-red-50 text-red-700 border-red-200',
                High: active
                  ? 'bg-warning text-white border-warning'
                  : 'bg-orange-50 text-orange-700 border-orange-200',
                Medium: active
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-amber-50 text-amber-800 border-amber-200',
              };
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setUrgency(lvl)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${colorMap[lvl]}`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Required Supplies */}
      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Required Relief Supplies *
          </label>
          <button
            type="button"
            onClick={addItemRow}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>

        <div className="space-y-2">
          {requiredItems.map((row, idx) => (
            <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <select
                value={row.itemName}
                onChange={(e) => updateItemRow(idx, 'itemName', e.target.value)}
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              >
                {RELIEF_ITEMS.map((item) => (
                  <option key={item.itemName} value={item.itemName}>
                    {item.itemName} ({item.unit})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={row.quantity}
                onChange={(e) => updateItemRow(idx, 'quantity', e.target.value)}
                className="w-24 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              />
              {requiredItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeItemRow(idx)}
                  className="p-2 rounded-xl text-slate-400 hover:text-emergency hover:bg-red-50 transition"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Location Picker */}
      <div className="space-y-3">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
          Pinpoint Emergency Location (GPS or Drag Marker) *
        </label>
        <LocationPickerMap
          coordinates={coordinates}
          onChange={(coords, source) => {
            setCoordinates(coords);
            setLocationSource(source);
          }}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Street Address / Locality *
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Korlagunta Colony, Tirupati"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nearby Landmark
            </label>
            <input
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. Near Municipal High School"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Situation Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Water level, blocked roads, medical condition, floor number..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Optional Supporting Photo (Max 3 MB)
          </label>
          <label className="flex flex-col items-center justify-center h-[84px] rounded-xl border-2 border-dashed border-slate-200 hover:border-brand bg-slate-50 cursor-pointer px-4 text-center transition">
            <Camera className="w-5 h-5 text-slate-500 mb-1" />
            <span className="text-xs text-slate-600 truncate max-w-full">
              {imageFile ? imageFile.name : 'Upload JPEG, PNG, or WebP photo'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={submitting}
          onClick={() => submitForm(false)}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emergency text-white text-sm font-bold hover:bg-red-700 shadow-sm disabled:opacity-60 transition"
        >
          <CheckCircle2 className="w-4 h-4" />
          {submitting ? 'Dispatching SOS...' : 'Send Emergency SOS Now'}
        </button>
      </div>
    </div>
  );
}
