import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LocateFixed, ShieldCheck, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import {
  DEFAULT_CENTER,
  TRANSPORTATION_OPTIONS,
  VOLUNTEER_SKILLS,
} from '../../utils/constants';
import Logo from '../../components/Logo';

export default function RegisterPage() {
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get('role') === 'volunteer' ? 'volunteer' : 'citizen';

  const { register } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState(initialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Tirupati');

  // Volunteer fields
  const [skills, setSkills] = useState(['First Aid', 'Food Distribution']);
  const [transportationType, setTransportationType] = useState('two_wheeler');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [locationConsent, setLocationConsent] = useState(false);
  const [coordinates, setCoordinates] = useState([DEFAULT_CENTER.lng, DEFAULT_CENTER.lat]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleSkill = (skill) => {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const detectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoordinates([
          Number(pos.coords.longitude.toFixed(5)),
          Number(pos.coords.latitude.toFixed(5)),
        ]);
        setLocationConsent(true);
        toast.success('Current coordinates captured.');
      },
      () => toast.error('Unable to read GPS location.')
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (role === 'volunteer' && skills.length === 0) {
      setError('Select at least one volunteer skill.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        city: city.trim(),
        ...(role === 'volunteer'
          ? {
              skills,
              transportationType,
              locationConsent,
              coordinates,
              emergencyContact: {
                name: emergencyContactName.trim(),
                phone: emergencyContactPhone.trim(),
              },
            }
          : {}),
      };

      const data = await register(payload);
      toast.success(data.message);
      navigate(role === 'volunteer' ? '/volunteer' : '/citizen');
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex justify-center">
          <Link to="/">
            <Logo />
          </Link>
        </div>

        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-7 space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-navy">Create a ReliefSync Account</h1>
            <p className="text-sm text-slate-500 mt-1">
              Administrator accounts are provisioned internally and cannot be self-registered.
            </p>
          </div>

          {/* Role Toggle */}
          <div className="grid grid-cols-2 gap-3 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setRole('citizen')}
              className={`py-2.5 rounded-lg text-sm font-bold transition ${
                role === 'citizen' ? 'bg-white text-navy shadow-sm' : 'text-slate-600'
              }`}
            >
              Citizen / Requester
            </button>
            <button
              type="button"
              onClick={() => setRole('volunteer')}
              className={`py-2.5 rounded-lg text-sm font-bold transition ${
                role === 'volunteer' ? 'bg-white text-brand shadow-sm' : 'text-slate-600'
              }`}
            >
              Volunteer Responder
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password (min 6 characters) *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            {role === 'volunteer' && (
              <div className="space-y-4 pt-4 border-t border-slate-200">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>
                    New volunteers remain <strong>pending</strong> until verified by an Incident
                    Commander.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Select Your Field Skills *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {VOLUNTEER_SKILLS.map((skill) => {
                      const active = skills.includes(skill);
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => toggleSkill(skill)}
                          className={`px-3 py-2 rounded-xl border text-xs font-semibold text-left transition ${
                            active
                              ? 'bg-blue-50 border-brand text-brand'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          {skill}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Transportation Type *
                    </label>
                    <select
                      value={transportationType}
                      onChange={(e) => setTransportationType(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {TRANSPORTATION_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Current GPS Location
                    </label>
                    <button
                      type="button"
                      onClick={detectLocation}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                    >
                      <LocateFixed className="w-4 h-4 text-brand" />
                      Detect ({coordinates[1].toFixed(3)}, {coordinates[0].toFixed(3)})
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Emergency Contact Name
                    </label>
                    <input
                      type="text"
                      value={emergencyContactName}
                      onChange={(e) => setEmergencyContactName(e.target.value)}
                      placeholder="Next of kin"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Emergency Contact Phone
                    </label>
                    <input
                      type="tel"
                      value={emergencyContactPhone}
                      onChange={(e) => setEmergencyContactPhone(e.target.value)}
                      placeholder="+91-..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={locationConsent}
                    onChange={(e) => setLocationConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-brand focus:ring-brand"
                  />
                  <span>
                    I consent to sharing my approximate coordinates during active availability and
                    assignments for nearest-responder dispatch matching.
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-navy text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-60 transition"
            >
              <UserPlus className="w-4 h-4" />
              {loading
                ? 'Creating Account...'
                : role === 'volunteer'
                ? 'Submit Volunteer Application'
                : 'Create Citizen Account'}
            </button>
          </form>

          <p className="text-center text-xs text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="font-bold text-brand hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
