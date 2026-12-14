import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import {
  LocateFixed,
  LayoutGrid,
  Map as MapIcon,
  Search,
  UserCheck,
  Package,
  Clock,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  DEFAULT_CENTER,
  RELIEF_ITEMS,
  URGENCY_LEVELS,
  VOLUNTEER_SKILLS,
} from '../utils/constants';
import { StatusBadge, UrgencyBadge } from './StatusBadges';
import { formatTimeAgo } from '../utils/formatters';

function createColorIcon(color, label = '', ring = '#ffffff') {
  return L.divIcon({
    className: 'custom-div-icon',
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:${color};border:3px solid ${ring};box-shadow:0 3px 8px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:800;">${label}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

const ICONS = {
  Critical: createColorIcon('#DC2626', '!'),
  High: createColorIcon('#F97316', '!'),
  Medium: createColorIcon('#EAB308', ''),
  AvailableVol: createColorIcon('#16A34A', 'V'),
  AssignedVol: createColorIcon('#2563EB', 'V'),
  Center: createColorIcon('#7C3AED', 'H'),
};

function LocateControl({ onLocated }) {
  const map = useMap();
  const handleLocate = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = [pos.coords.latitude, pos.coords.longitude];
        map.setView(coords, 14);
        if (onLocated) onLocated(coords);
      },
      () => toast.error('Unable to read current position.')
    );
  };

  return (
    <button
      type="button"
      onClick={handleLocate}
      className="absolute top-3 right-3 z-[400] bg-white border border-slate-200 shadow-md px-3 py-2 rounded-xl text-xs font-semibold text-navy hover:bg-slate-50 flex items-center gap-1.5"
    >
      <LocateFixed className="w-4 h-4 text-brand" />
      Locate Me
    </button>
  );
}

function ClusteredSOSLayer({ requests, onSelectSOS }) {
  const map = useMap();
  const clusterRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    if (clusterRef.current) {
      map.removeLayer(clusterRef.current);
    }

    const clusterGroup = L.markerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 42,
    });

    requests.forEach((sos) => {
      if (!sos.location?.coordinates) return;
      const [lng, lat] = sos.location.coordinates;
      const icon = ICONS[sos.urgency] || ICONS.Medium;
      const marker = L.marker([lat, lng], { icon });
      marker.on('click', () => onSelectSOS(sos));
      marker.bindTooltip(`${sos.requestId} · ${sos.urgency} ${sos.emergencyType}`, {
        direction: 'top',
      });
      clusterGroup.addLayer(marker);
    });

    map.addLayer(clusterGroup);
    clusterRef.current = clusterGroup;

    return () => {
      if (clusterRef.current) {
        map.removeLayer(clusterRef.current);
      }
    };
  }, [map, requests, onSelectSOS]);

  return null;
}

export default function CommandMap({
  requests = [],
  volunteers = [],
  centers = [],
  inventory = [],
  onOpenDispatch,
  onFetchRecommendations,
}) {
  const [viewMode, setViewMode] = useState('map');
  const [search, setSearch] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [itemFilter, setItemFilter] = useState('All');
  const [skillFilter, setSkillFilter] = useState('All');

  const [selectedSOS, setSelectedSOS] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter === 'Active' && ['Delivered', 'Cancelled'].includes(r.status)) {
        return false;
      }
      if (statusFilter !== 'All' && statusFilter !== 'Active' && r.status !== statusFilter) {
        return false;
      }
      if (urgencyFilter !== 'All' && r.urgency !== urgencyFilter) return false;
      if (
        itemFilter !== 'All' &&
        !(r.requiredItems || []).some((it) => it.itemName === itemFilter)
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          r.requestId?.toLowerCase().includes(q) ||
          r.address?.toLowerCase().includes(q) ||
          r.requesterName?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [requests, statusFilter, urgencyFilter, itemFilter, search]);

  const filteredVolunteers = useMemo(() => {
    return volunteers.filter((v) => {
      if (v.verificationStatus !== 'approved') return false;
      if (v.availability === 'offline') return false;
      if (skillFilter !== 'All' && !(v.skills || []).includes(skillFilter)) return false;
      return true;
    });
  }, [volunteers, skillFilter]);

  const handleSelectSOS = async (sos) => {
    setSelectedSOS(sos);
    if (onFetchRecommendations && !['Delivered', 'Cancelled'].includes(sos.status)) {
      setLoadingRecs(true);
      try {
        const recs = await onFetchRecommendations(sos._id);
        setRecommendations(recs || []);
      } catch {
        setRecommendations([]);
      } finally {
        setLoadingRecs(false);
      }
    } else {
      setRecommendations([]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & View Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Request ID or location..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <select
          value={urgencyFilter}
          onChange={(e) => setUrgencyFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-medium"
        >
          <option value="All">All Urgencies</option>
          {URGENCY_LEVELS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-medium"
        >
          <option value="Active">Active Incidents</option>
          <option value="All">All Statuses</option>
          <option value="Requested">Requested</option>
          <option value="Assigned">Assigned</option>
          <option value="En Route">En Route</option>
          <option value="Reassignment Required">Reassignment Required</option>
          <option value="Delivery Issue">Delivery Issue</option>
          <option value="Delivered">Delivered</option>
        </select>

        <select
          value={itemFilter}
          onChange={(e) => setItemFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-medium"
        >
          <option value="All">All Relief Items</option>
          {RELIEF_ITEMS.map((i) => (
            <option key={i.itemName} value={i.itemName}>
              {i.itemName}
            </option>
          ))}
        </select>

        <select
          value={skillFilter}
          onChange={(e) => setSkillFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-medium"
        >
          <option value="All">All Volunteer Skills</option>
          {VOLUNTEER_SKILLS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="flex rounded-xl border border-slate-200 p-0.5 bg-slate-100">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
              viewMode === 'map' ? 'bg-white text-navy shadow-sm' : 'text-slate-600'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" /> Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
              viewMode === 'cards' ? 'bg-white text-navy shadow-sm' : 'text-slate-600'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Cards
          </button>
        </div>
      </div>

      {/* Main Split View: Map/Cards + Selected Incident Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={selectedSOS ? 'xl:col-span-8' : 'xl:col-span-12'}>
          {viewMode === 'map' ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="relative h-[540px]">
                <MapContainer
                  center={[DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]}
                  zoom={12}
                  style={{ width: '100%', height: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap contributors"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <LocateControl />
                  <ClusteredSOSLayer requests={filteredRequests} onSelectSOS={handleSelectSOS} />

                  {/* Volunteers */}
                  {filteredVolunteers.map((v) => {
                    if (!v.location?.coordinates) return null;
                    const [lng, lat] = v.location.coordinates;
                    const isAssigned = v.availability === 'busy' || v.activeAssignmentCount > 0;
                    return (
                      <Marker
                        key={v._id}
                        position={[lat, lng]}
                        icon={isAssigned ? ICONS.AssignedVol : ICONS.AvailableVol}
                      >
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-bold">{v.user?.name}</p>
                            <p className="text-slate-600">
                              {isAssigned ? 'Assigned Volunteer' : 'Available Volunteer'}
                            </p>
                            <p>{(v.skills || []).join(', ')}</p>
                          </div>
                        </Popup>
                      </Marker>
                    );
                  })}

                  {/* Relief Distribution Centers */}
                  {centers.map((c) => (
                    <Marker
                      key={c._id}
                      position={[c.location.coordinates[1], c.location.coordinates[0]]}
                      icon={ICONS.Center}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-bold text-purple-800">{c.name}</p>
                          <p>{c.address}</p>
                          <p className="text-slate-500">{c.contactPhone}</p>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
              </div>

              {/* Legend */}
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-red-600" /> Critical SOS
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-orange-500" /> High SOS
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-yellow-500" /> Medium SOS
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-green-600" /> Available Volunteer
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-blue-600" /> Assigned Volunteer
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-purple-600" /> Relief Center
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRequests.map((sos) => (
                <div
                  key={sos._id}
                  onClick={() => handleSelectSOS(sos)}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-brand cursor-pointer transition space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">
                      {sos.requestId}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <UrgencyBadge urgency={sos.urgency} />
                      <StatusBadge status={sos.status} />
                    </div>
                  </div>
                  <p className="text-sm font-bold text-navy">{sos.emergencyType}</p>
                  <p className="text-xs text-slate-600">{sos.address}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>{sos.affectedPeople} affected</span>
                    <span>{formatTimeAgo(sos.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Selected SOS Detailed Incident Panel */}
        {selectedSOS && (
          <aside className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-navy">
                    {selectedSOS.requestId}
                  </span>
                  <UrgencyBadge urgency={selectedSOS.urgency} />
                </div>
                <h3 className="text-base font-extrabold text-navy mt-1.5">
                  {selectedSOS.emergencyType}
                </h3>
                <StatusBadge status={selectedSOS.status} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedSOS(null)}
                className="text-xs font-semibold text-slate-400 hover:text-navy"
              >
                Close
              </button>
            </div>

            <div className="text-xs space-y-2 text-slate-600">
              <p>
                <strong className="text-navy">Requester:</strong> {selectedSOS.requesterName} (
                {selectedSOS.contactNumber})
              </p>
              <p className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span>{selectedSOS.affectedPeople} affected people</span>
                <Clock className="w-3.5 h-3.5 text-slate-400 ml-2" />
                <span>{formatTimeAgo(selectedSOS.createdAt)}</span>
              </p>
              <p>
                <strong className="text-navy">Location:</strong> {selectedSOS.address}
                {selectedSOS.landmark ? ` · ${selectedSOS.landmark}` : ''}
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Required Supplies &amp; Depot Stock
              </p>
              {(selectedSOS.requiredItems || []).map((reqItem, idx) => {
                const matchedInv = inventory.filter(
                  (inv) => inv.category === reqItem.itemName || inv.itemName === reqItem.itemName
                );
                const totalAvail = matchedInv.reduce((acc, i) => acc + i.availableQuantity, 0);
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg"
                  >
                    <span className="font-semibold text-navy">
                      {reqItem.itemName} ({reqItem.quantity} {reqItem.unit})
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        totalAvail >= reqItem.quantity ? 'text-success' : 'text-emergency'
                      }`}
                    >
                      <Package className="w-3 h-3 inline mr-1" />
                      {totalAvail} avail
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Recommended Volunteers Preview */}
            {['Requested', 'Reassignment Required', 'Delivery Issue'].includes(
              selectedSOS.status
            ) && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Top Recommended Volunteers
                </p>
                {loadingRecs ? (
                  <p className="text-xs text-slate-400">Calculating geospatial matches...</p>
                ) : recommendations.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 p-2.5 rounded-lg">
                    No available volunteers within radius. Use manual dispatch to override.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recommendations.slice(0, 3).map((rec) => (
                      <div
                        key={rec.volunteerId}
                        className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-navy truncate">{rec.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {rec.distanceKm} km · {rec.relevantSkills.slice(0, 2).join(', ')}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-blue-100 text-brand font-extrabold text-[11px] shrink-0">
                          {rec.matchingScore}/100
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onOpenDispatch(selectedSOS)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700 transition mt-2"
                >
                  <UserCheck className="w-4 h-4" />
                  Assign Volunteer &amp; Reserve Stock
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
