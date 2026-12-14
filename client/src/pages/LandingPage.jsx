import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, CircleMarker, Popup, TileLayer } from 'react-leaflet';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Box,
  CheckCircle,
  Clock,
  HelpCircle,
  MapPin,
  ShieldCheck,
  Truck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_CENTER, DEMO_MODE } from '../utils/constants';
import Logo from '../components/Logo';
import SOSRequestForm from '../components/SOSRequestForm';

const FAQS = [
  {
    q: 'Do citizens need an account before requesting emergency help?',
    a: 'No. Citizens can submit an SOS immediately via the quick emergency form and receive a private tracking ID and link without lengthy registration.',
  },
  {
    q: 'How are volunteers verified before dispatch?',
    a: 'Every newly registered volunteer remains in a pending state until reviewed and approved by an Incident Commander.',
  },
  {
    q: 'How does ReliefSync verify that relief supplies reached the recipient?',
    a: 'Upon arrival, the volunteer triggers a 6-digit cryptographically random OTP sent to the recipient. Entering the OTP atomically deducts reserved inventory and completes the delivery.',
  },
  {
    q: 'What happens if a volunteer loses mobile internet in the field?',
    a: 'Assigned tasks are cached locally in IndexedDB via Dexie.js. Volunteers can inspect supply details, view text addresses, and queue status updates that auto-sync when connectivity returns.',
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [publicData, setPublicData] = useState(null);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [trackCode, setTrackCode] = useState('');

  useEffect(() => {
    api
      .get('/public/stats')
      .then((res) => setPublicData(res.data))
      .catch(() => {});
  }, []);

  const stats = publicData?.stats;
  const isDemo = publicData?.demoMode ?? DEMO_MODE;
  const dashboardPath =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'volunteer'
      ? '/volunteer'
      : user?.role === 'citizen'
      ? '/citizen'
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-navy">
      {/* Official Hackathon Demonstration Disclaimer */}
      <div className="bg-navy text-slate-200 text-xs px-4 py-2 text-center border-b border-slate-800">
        <span className="font-semibold text-amber-400">HACKATHON DEMONSTRATION NOTICE:</span>{' '}
        ReliefSync is a demonstration crisis logistics platform and is{' '}
        <strong className="text-white">not an official government or emergency dispatch service</strong>.
        For real emergencies, call 112 / 911 immediately.
        {isDemo && (
          <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-blue-600/30 text-blue-200 border border-blue-500/40 font-semibold">
            Demo Mode Active · Tirupati Sample Data
          </span>
        )}
      </div>

      {/* Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" aria-label="ReliefSync Home">
            <Logo />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#home" className="hover:text-navy transition">
              Home
            </a>
            <a href="#features" className="hover:text-navy transition">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-navy transition">
              How It Works
            </a>
            <a href="#about" className="hover:text-navy transition">
              About
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {dashboardPath ? (
              <Link
                to={dashboardPath}
                className="px-4 py-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-blue-700 transition"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-xl bg-navy text-white text-sm font-semibold hover:bg-slate-800 transition"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-emergency text-xs font-bold">
              <Activity className="w-3.5 h-3.5" />
              Real-Time Humanitarian Dispatch Platform
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-navy leading-[1.1]">
              Connecting Help. Saving Lives.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Real-time emergency coordination connecting people in need with verified volunteers
              and essential relief resources.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setSosModalOpen(true)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emergency text-white font-bold text-sm hover:bg-red-700 shadow-md transition"
              >
                <AlertOctagon className="w-5 h-5" />
                Request Emergency Help
              </button>
              <Link
                to="/register?role=volunteer"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-brand text-white font-bold text-sm hover:bg-blue-700 shadow-sm transition"
              >
                <Users className="w-5 h-5" />
                Become a Volunteer
              </Link>
            </div>

            {/* Quick Request Tracking Lookup */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (trackCode.trim()) {
                  window.location.href = `/track/${encodeURIComponent(trackCode.trim().toUpperCase())}`;
                }
              }}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-2 max-w-md"
            >
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="Track SOS ID (e.g. SOS-2026-1001)"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
              >
                Track Status
              </button>
            </form>
          </div>

          {/* Interactive Map Preview + Humanitarian Illustration Card */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-slate-900 rounded-2xl p-4 text-white shadow-xl border border-slate-800">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-400">
                    Live Response Sector Preview
                  </p>
                  <h2 className="text-sm font-semibold">
                    {DEFAULT_CENTER.city} · Anonymized Zones &amp; Relief Hubs
                  </h2>
                </div>
                {isDemo && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] font-semibold">
                    Simulated Demo Data
                  </span>
                )}
              </div>

              <div className="h-64 rounded-xl overflow-hidden border border-slate-700">
                <MapContainer
                  center={[DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]}
                  zoom={12}
                  scrollWheelZoom={false}
                  style={{ width: '100%', height: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap contributors"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {(publicData?.centers || []).map((c) => (
                    <CircleMarker
                      key={c._id}
                      center={[c.location.coordinates[1], c.location.coordinates[0]]}
                      radius={8}
                      pathOptions={{ color: '#7C3AED', fillColor: '#7C3AED', fillOpacity: 0.85 }}
                    >
                      <Popup>
                        <strong>{c.name}</strong>
                        <br />
                        Relief Distribution Hub
                      </Popup>
                    </CircleMarker>
                  ))}
                  {(publicData?.anonymizedMapZones || []).map((z) => {
                    const color =
                      z.urgency === 'Critical'
                        ? '#DC2626'
                        : z.urgency === 'High'
                        ? '#F97316'
                        : '#EAB308';
                    return (
                      <CircleMarker
                        key={z.id}
                        center={[z.coordinates[1], z.coordinates[0]]}
                        radius={7}
                        pathOptions={{ color, fillColor: color, fillOpacity: 0.7 }}
                      >
                        <Popup>
                          <strong>{z.emergencyType}</strong> ({z.urgency})
                          <br />
                          Status: {z.status}
                        </Popup>
                      </CircleMarker>
                    );
                  })}
                </MapContainer>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Critical Zone
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> High Priority
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Relief Center
                </span>
                <span className="text-slate-400">Exact victim locations hidden publicly</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Database Statistics */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-6 w-full z-20">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 bg-white rounded-2xl shadow-md border border-slate-200 p-5">
          {[
            { label: 'Total SOS Logged', value: stats?.totalRequests ?? '—', color: 'text-navy' },
            {
              label: 'Active Dispatches',
              value: stats?.activeRequestsCount ?? '—',
              color: 'text-emergency',
            },
            {
              label: 'Verified Volunteers',
              value: stats?.verifiedVolunteers ?? '—',
              color: 'text-brand',
            },
            {
              label: 'Deliveries Completed',
              value: stats?.deliveredCount ?? '—',
              color: 'text-success',
            },
            {
              label: 'Relief Units Ready',
              value: stats?.availableReliefUnits ?? '—',
              color: 'text-navy',
            },
          ].map((item) => (
            <div key={item.label} className="p-2">
              <p className="text-xs font-medium text-slate-500">{item.label}</p>
              <p className={`text-2xl font-extrabold mt-1 ${item.color}`}>{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-brand">Platform Capabilities</p>
          <h2 className="text-3xl font-extrabold text-navy mt-1">
            Built for Real-World Disaster Logistics
          </h2>
          <p className="text-sm text-slate-600 mt-2">
            Every workflow is designed for high-stress field conditions, scarce inventory, and
            unreliable connectivity.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: MapPin,
              title: 'Geospatial SOS & Command Map',
              desc: 'Browser GPS detection with draggable pin fallback, marker clustering, and protected victim coordinates.',
            },
            {
              icon: Users,
              title: '100-Point Volunteer Matching',
              desc: 'MongoDB 2dsphere proximity search weighted by distance, skills, workload, reliability, and vehicle suitability.',
            },
            {
              icon: Box,
              title: 'Atomic Relief Inventory',
              desc: 'Stock is reserved on dispatch, deducted only on verified delivery, and automatically released if reassigned.',
            },
            {
              icon: ShieldCheck,
              title: '6-Digit OTP Verification',
              desc: 'Crypto-hashed recipient OTPs with 5-minute expiry, 3-attempt limits, and audited commander exception flow.',
            },
            {
              icon: WifiOff,
              title: 'Offline PWA Field Resilience',
              desc: 'IndexedDB task caching via Dexie.js with idempotent queued updates that sync automatically when signal returns.',
            },
            {
              icon: Truck,
              title: 'Live Socket.IO Status Pipeline',
              desc: 'Real-time updates across Citizen, Volunteer, and Incident Command dashboards with full audit timelines.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition space-y-3"
              >
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-brand flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-navy">{feat.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-brand">End-to-End Flow</p>
              <h2 className="text-3xl font-extrabold text-navy mt-1">How ReliefSync Works</h2>
            </div>
            {/* Humanitarian SVG Illustration */}
            <svg
              viewBox="0 0 220 56"
              className="w-48 h-12 text-brand hidden sm:block"
              aria-hidden="true"
            >
              <rect x="4" y="14" width="44" height="28" rx="8" fill="#FEE2E2" stroke="#DC2626" />
              <text x="26" y="32" textAnchor="middle" fontSize="11" fontWeight="700" fill="#DC2626">
                SOS
              </text>
              <path d="M52 28 H82" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 3" />
              <rect x="86" y="14" width="52" height="28" rx="8" fill="#DBEAFE" stroke="#2563EB" />
              <text x="112" y="32" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1E40AF">
                MATCH
              </text>
              <path d="M142 28 H170" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 3" />
              <rect x="174" y="14" width="42" height="28" rx="8" fill="#DCFCE7" stroke="#16A34A" />
              <text x="195" y="32" textAnchor="middle" fontSize="10" fontWeight="700" fill="#166534">
                OTP
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Citizen Raises SOS',
                desc: 'Submits emergency details, GPS pin, and supply quantities with instant tracking code.',
              },
              {
                step: '02',
                title: 'Commander Matches & Reserves',
                desc: 'Command Center evaluates top-5 nearby verified volunteers and reserves depot stock.',
              },
              {
                step: '03',
                title: 'Volunteer Delivers (Online/Offline)',
                desc: 'Accepts dispatch, navigates via OpenStreetMap/Google Maps, and updates progress.',
              },
              {
                step: '04',
                title: 'OTP Verified Completion',
                desc: 'Recipient shares 6-digit OTP; inventory is deducted and analytics update live.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-slate-50 border border-slate-200 p-5 space-y-2"
              >
                <span className="text-xs font-extrabold text-brand">{item.step}</span>
                <h3 className="text-base font-bold text-navy">{item.title}</h3>
                <p className="text-sm text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Volunteer CTA & FAQ */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 bg-navy text-white rounded-2xl p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-400">
              <CheckCircle className="w-4 h-4" /> Verified Field Network
            </span>
            <h2 className="text-2xl font-extrabold">Join the Verified Volunteer Corps</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Register with your skills (First Aid, Medical Assistance, Logistics, Transportation),
              service radius, and emergency contact. Once approved by an Incident Commander, you
              can toggle online to accept nearby missions.
            </p>
          </div>
          <Link
            to="/register?role=volunteer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand text-white text-sm font-bold hover:bg-blue-700 transition"
          >
            Register as a Volunteer
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-brand" />
            <h2 className="text-2xl font-extrabold text-navy">Frequently Asked Questions</h2>
          </div>
          <div className="space-y-3">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1.5"
              >
                <h3 className="text-sm font-bold text-navy">{item.q}</h3>
                <p className="text-sm text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-navy text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs">
          <Logo light size="sm" />
          <p className="text-slate-400">
            Hackathon Demonstration Project · Not an official emergency dispatch service · Default
            Demo Region: Tirupati, AP
          </p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-white">
              Login
            </Link>
            <Link to="/register" className="hover:text-white">
              Register
            </Link>
            <button
              type="button"
              onClick={() => setSosModalOpen(true)}
              className="text-red-400 font-semibold hover:text-red-300"
            >
              Quick SOS
            </button>
          </div>
        </div>
      </footer>

      {/* Quick SOS Modal */}
      {sosModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 overflow-y-auto p-4 flex items-start justify-center">
          <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 my-8 overflow-hidden">
            <div className="px-6 py-4 bg-emergency text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5" />
                <div>
                  <h2 className="text-base font-bold">Quick Emergency SOS Dispatch</h2>
                  <p className="text-xs text-red-100">
                    No lengthy signup required · Protected by private tracking token
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSosModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-red-700 transition"
                aria-label="Close SOS modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <SOSRequestForm onCancel={() => setSosModalOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
