import { useEffect, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { LocateFixed, MapPin, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { DEFAULT_CENTER } from '../utils/constants';

const pinIcon = L.divIcon({
  className: 'custom-div-icon',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#DC2626;border:3px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.35);"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapCenterSync({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center[1], center[0]], map.getZoom());
  }, [center, map]);
  return null;
}

function DraggablePin({ coordinates, onChange }) {
  useMapEvents({
    click(e) {
      onChange([Number(e.latlng.lng.toFixed(5)), Number(e.latlng.lat.toFixed(5))], 'manual_map');
    },
  });

  return (
    <Marker
      draggable
      position={[coordinates[1], coordinates[0]]}
      icon={pinIcon}
      eventHandlers={{
        dragend(e) {
          const { lat, lng } = e.target.getLatLng();
          onChange([Number(lng.toFixed(5)), Number(lat.toFixed(5))], 'manual_map');
        },
      }}
    />
  );
}

export default function LocationPickerMap({
  coordinates = [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
  onChange,
  height = '260px',
}) {
  const [locating, setLocating] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const detectGPS = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser. Enter location manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lng = Number(pos.coords.longitude.toFixed(5));
        const lat = Number(pos.coords.latitude.toFixed(5));
        onChange([lng, lat], 'gps');
        toast.success('GPS location detected.');
        setLocating(false);
      },
      (err) => {
        toast.error(err.message || 'Unable to detect GPS. Drag the map pin or enter coordinates.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={detectGPS}
          disabled={locating}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 transition"
        >
          <LocateFixed className={`w-4 h-4 ${locating ? 'animate-spin' : ''}`} />
          {locating ? 'Detecting GPS...' : 'Detect My GPS Location'}
        </button>

        <span className="text-xs text-slate-600 flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5 text-emergency" />
          Lat: {Number(coordinates[1]).toFixed(4)}, Lng: {Number(coordinates[0]).toFixed(4)}
        </span>
      </div>

      {isOnline ? (
        <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm" style={{ height }}>
          <MapContainer
            center={[coordinates[1], coordinates[0]]}
            zoom={13}
            style={{ width: '100%', height: '100%' }}
          >
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapCenterSync center={coordinates} />
            <DraggablePin coordinates={coordinates} onChange={onChange} />
          </MapContainer>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <WifiOff className="w-4 h-4" />
            Offline Text Location Fallback
          </div>
          <p>Map tiles require an internet connection. Enter approximate latitude/longitude or rely on your detailed address &amp; landmark below.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Latitude (Manual Fallback)
          </label>
          <input
            type="number"
            step="0.0001"
            value={coordinates[1]}
            onChange={(e) => onChange([coordinates[0], Number(e.target.value)], 'manual_text')}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Longitude (Manual Fallback)
          </label>
          <input
            type="number"
            step="0.0001"
            value={coordinates[0]}
            onChange={(e) => onChange([Number(e.target.value), coordinates[1]], 'manual_text')}
            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>
      </div>
    </div>
  );
}
