export const EMERGENCY_TYPES = [
  'Flood',
  'Earthquake',
  'Cyclone',
  'Fire',
  'Landslide',
  'Medical Emergency',
  'Food Shortage',
  'Other',
];

export const URGENCY_LEVELS = ['Critical', 'High', 'Medium'];

export const RELIEF_ITEMS = [
  { itemName: 'Drinking Water', unit: 'cases' },
  { itemName: 'Food Packets', unit: 'packs' },
  { itemName: 'Medical Kits', unit: 'kits' },
  { itemName: 'First Aid Kits', unit: 'kits' },
  { itemName: 'Blankets', unit: 'units' },
  { itemName: 'Hygiene Kits', unit: 'kits' },
  { itemName: 'Baby Supplies', unit: 'packs' },
  { itemName: 'Emergency Shelter Kits', unit: 'tents' },
  { itemName: 'Other Essentials', unit: 'kits' },
];

export const VOLUNTEER_SKILLS = [
  'First Aid',
  'Medical Assistance',
  'Food Distribution',
  'Transportation',
  'Logistics',
  'Communication',
  'General Assistance',
  'Technical Support',
];

export const TRANSPORTATION_OPTIONS = [
  { value: 'two_wheeler', label: 'Two Wheeler / Bike' },
  { value: 'car', label: 'Car / SUV' },
  { value: 'van', label: 'Relief Van / Pickup' },
  { value: 'ambulance', label: 'Ambulance / Medical Vehicle' },
  { value: 'boat', label: 'Rescue Boat' },
  { value: 'bicycle', label: 'Bicycle' },
  { value: 'on_foot', label: 'On Foot' },
  { value: 'other', label: 'Other' },
];

export const DEFAULT_CENTER = {
  lat: Number(import.meta.env.VITE_DEFAULT_MAP_LAT) || 13.6288,
  lng: Number(import.meta.env.VITE_DEFAULT_MAP_LNG) || 79.4192,
  city: import.meta.env.VITE_DEFAULT_MAP_CITY || 'Tirupati, Andhra Pradesh',
};

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== 'false';

export const URGENCY_STYLES = {
  Critical: {
    badge: 'bg-red-100 text-red-800 border-red-200',
    dot: 'bg-red-600',
    hex: '#DC2626',
  },
  High: {
    badge: 'bg-orange-100 text-orange-800 border-orange-200',
    dot: 'bg-orange-500',
    hex: '#F97316',
  },
  Medium: {
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    hex: '#EAB308',
  },
};

export const STATUS_STYLES = {
  Requested: 'bg-slate-100 text-slate-800 border-slate-300',
  Assigned: 'bg-blue-100 text-blue-800 border-blue-200',
  'En Route': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Delivered: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-slate-200 text-slate-600 border-slate-300',
  'Reassignment Required': 'bg-orange-100 text-orange-800 border-orange-300',
  'Delivery Issue': 'bg-red-100 text-red-800 border-red-300',
};
