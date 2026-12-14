import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import api, { getErrorMessage } from '../../services/api';
import Logo from '../../components/Logo';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState('verifying');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing verification token.');
      return;
    }
    api
      .post('/auth/verify-email', { token })
      .then((res) => {
        setStatus('success');
        setMessage(res.data.message || 'Email verified successfully.');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(getErrorMessage(err, 'Verification failed or link expired.'));
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-surface flex flex-col justify-center px-4">
      <div className="max-w-md w-full mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center space-y-4">
        <div className="flex justify-center">
          <Logo />
        </div>
        {status === 'success' ? (
          <CheckCircle2 className="w-12 h-12 text-success mx-auto" />
        ) : status === 'error' ? (
          <XCircle className="w-12 h-12 text-emergency mx-auto" />
        ) : null}
        <h1 className="text-lg font-bold text-navy">{message}</h1>
        <Link
          to="/login"
          className="inline-block px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-bold hover:bg-blue-700"
        >
          Continue to Login
        </Link>
      </div>
    </div>
  );
}
