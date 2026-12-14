import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import Logo from '../../components/Logo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentInfo, setSentInfo] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      setSentInfo(data);
      toast.success('Reset instructions dispatched.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex justify-center">
          <Link to="/">
            <Logo />
          </Link>
        </div>
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-7 space-y-5">
          <div>
            <h1 className="text-xl font-extrabold text-navy">Reset Your Password</h1>
            <p className="text-xs text-slate-500 mt-1">
              Enter your registered email to receive a password reset link.
            </p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-brand text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>

          {sentInfo && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
              <p>{sentInfo.message}</p>
              {sentInfo.devResetToken && (
                <Link
                  to={`/reset-password?token=${sentInfo.devResetToken}`}
                  className="font-bold underline block"
                >
                  Open Dev Reset Link
                </Link>
              )}
            </div>
          )}

          <p className="text-center text-xs text-slate-500">
            <Link to="/login" className="text-brand font-semibold hover:underline">
              Back to Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
