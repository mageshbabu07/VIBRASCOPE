import React, { useState } from 'react';
import { Activity, ArrowLeft, MailCheck } from 'lucide-react';
import { useAuth } from '../components/auth/AuthContext.tsx';

interface AuthPageProps {
  onNavigate: (path: string) => void;
}

export function AuthPage({ onNavigate }: AuthPageProps) {
  const {
    user,
    isVerified,
    signInWithGoogle,
    signInEmail,
    registerEmail,
    resetPassword,
    resendVerification,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in the Firebase Console Authentication providers. Please use Google Sign-In or enable Email/Password in Firebase Console.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email or password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Sign-in popup was closed before completion.';
    }
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInEmail(email.trim(), password);
        onNavigate('/app/dashboard');
      } else if (mode === 'register') {
        await registerEmail(name.trim(), email.trim(), password);
        setNotice('Account created. Please check your inbox and verify your email address before accessing Firestore.');
      } else {
        await resetPassword(email.trim());
        setNotice('Password recovery email sent if an account exists for this address.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onNavigate('/app/dashboard');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if (user && !isVerified) {
    return (
      <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-3 text-amber-400">
            <MailCheck className="w-5 h-5" />
            <h2 className="text-lg font-semibold text-white">Verify Your Email Address</h2>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            Signed in as <span className="font-mono text-white">{user.email}</span>. Security rules require verified email addresses before reading or saving machinery records.
          </p>
          {notice && <p className="text-xs text-emerald-400">{notice}</p>}
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={async () => {
                setBusy(true);
                try {
                  await resendVerification();
                  setNotice('Verification email sent. Reload after clicking the link.');
                } catch (err) {
                  setError(mapAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 disabled:opacity-50"
            >
              Resend Verification Email
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium border border-slate-700 rounded-md hover:bg-slate-800"
            >
              I Verified My Email
            </button>
            <button
              onClick={logout}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col justify-center p-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to VibraScope</span>
        </button>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 lg:p-8 space-y-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-cyan-400">
              <Activity className="w-5 h-5" />
              <span className="font-display text-lg font-bold text-white">VibraScope</span>
            </div>
            <h1 className="text-xl font-semibold text-white pt-2">
              {mode === 'login' ? 'Sign in to your workspace' : mode === 'register' ? 'Create an operator account' : 'Reset your password'}
            </h1>
            <p className="text-xs text-slate-400">
              Access registered machines, historical baselines, and saved reports.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="w-full py-2.5 px-4 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 text-sm font-medium text-white transition-colors disabled:opacity-50"
          >
            Continue with Google
          </button>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-800" />
            <span className="px-3 text-xs text-slate-500">or with email</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Full Name</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rajesh Kumar"
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-md text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@workshop.com"
                className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-md text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-md text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
                {error}
              </div>
            )}

            {notice && (
              <div className="p-3 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 leading-relaxed">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors disabled:opacity-50"
            >
              {busy
                ? 'Processing...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : 'Send Reset Link'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-slate-800">
            {mode === 'login' ? (
              <>
                <button onClick={() => { setMode('register'); setError(null); setNotice(null); }} className="hover:text-white">
                  Create account
                </button>
                <button onClick={() => { setMode('reset'); setError(null); setNotice(null); }} className="hover:text-white">
                  Forgot password?
                </button>
              </>
            ) : (
              <button onClick={() => { setMode('login'); setError(null); setNotice(null); }} className="hover:text-white">
                Back to Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
