export function formatTimeAgo(dateInput) {
  if (!dateInput) return '—';
  const diffMs = Date.now() - new Date(dateInput).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatDateTime(dateInput) {
  if (!dateInput) return '—';
  return new Date(dateInput).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getGoogleMapsDirectionsUrl(coords, originCoords = null) {
  if (!Array.isArray(coords) || coords.length !== 2) return 'https://www.google.com/maps';
  const [lng, lat] = coords;
  const dest = `${lat},${lng}`;
  if (Array.isArray(originCoords) && originCoords.length === 2) {
    return `https://www.google.com/maps/dir/?api=1&origin=${originCoords[1]},${originCoords[0]}&destination=${dest}&travelmode=driving`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;
}

export function formatCoordinates(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return 'Unavailable';
  return `${Number(coords[1]).toFixed(4)}° N, ${Number(coords[0]).toFixed(4)}° E`;
}
