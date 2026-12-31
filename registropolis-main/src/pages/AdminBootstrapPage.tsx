import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { adminAPI } from '@/services/apiService';
import { realAuthAPI } from '@/services/authService';
import { isSupabaseConfigured } from '@/lib/supabase';
import { isStaffRole } from '@/config/adminAccess';

const AdminBootstrapPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isAdmin, isAuthenticated, isLoading, signIn, signOut } = useAuth();
  const [credentialMode, setCredentialMode] = useState<'create' | 'signin'>(
    searchParams.get('mode') === 'signin' ? 'signin' : 'create',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!isSupabaseConfigured()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 text-slate-900">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <h1 className="text-2xl font-semibold">Admin setup needs Supabase</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            This local copy is not connected to Supabase, so it cannot sign you in. Configure
            {' '}<code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> for the frontend,
            plus <code>SUPABASE_URL</code> and the private server-only <code>SUPABASE_SERVICE_ROLE_KEY</code>.
            Keep the service-role key out of frontend variables. Restart the app after configuring the
            environment. The deployment operator must also temporarily set <code>INITIAL_SUPERADMIN_EMAIL</code>
            to the verified account that should claim first-admin access.
          </p>
          <Link className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#1A3353]" to="/admin/login">
            <ArrowLeft size={15} /> Back to staff sign-in
          </Link>
        </section>
      </main>
    );
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoaderCircle className="h-7 w-7 animate-spin text-[#1A3353]" aria-label="Loading account" />
      </main>
    );
  }

  if (isAdmin && isStaffRole(user?.staffRole)) {
    return <Navigate to="/admin?tab=team" replace />;
  }

  const handleCredentialSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError('');
    setNotice('');

    try {
      if (credentialMode === 'create') {
        if (password.length < 8) throw new Error('Password must be at least 8 characters long.');
        if (password !== passwordConfirmation) throw new Error('The passwords do not match.');
        const result = await realAuthAPI.emailSignup(
          email,
          password,
          name,
          `${window.location.origin}/admin/setup?mode=signin`,
        );
        if (result.requiresEmailConfirmation) {
          setCredentialMode('signin');
          setPassword('');
          setPasswordConfirmation('');
          setNotice('If these credentials are new, check your email for a confirmation message. If you already have an account, sign in here to continue administrator setup.');
          return;
        }
        if (!result.token) throw new Error('Supabase did not return an active session. Confirm your email, then sign in here.');
        localStorage.setItem('auth_token', result.token);
        const { user: profile } = await realAuthAPI.getCurrentUser(result.token);
        signIn(profile);
        setNotice('Credentials created. Continue below to claim first-administrator access.');
      } else {
        const result = await realAuthAPI.emailLogin(email, password);
        localStorage.setItem('auth_token', result.token);
        const { user: profile } = await realAuthAPI.getCurrentUser(result.token);
        signIn(profile);
        setNotice('Signed in. Continue below to claim first-administrator access.');
      }
    } catch (authError) {
      const message = authError instanceof Error ? authError.message : 'Could not create or verify your login credentials.';
      setError(message);
      console.error('First-admin credential setup failed:', authError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!acknowledged) return;

    setIsSubmitting(true);
    setError('');
    try {
      const result = await adminAPI.bootstrapFirstSuperadmin();
      if (!result.success) throw new Error(result.message || 'First-admin setup could not be completed');
      const { user: updatedUser } = await realAuthAPI.getCurrentUser();
      signIn(updatedUser);
      navigate('/admin?tab=team', { replace: true });
    } catch (setupError) {
      const message = setupError instanceof Error ? setupError.message : 'First-admin setup failed';
      setError(message);
      console.error('First-admin setup failed:', setupError);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-10 text-slate-900">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <Link to="/admin/login" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-[#1A3353]">
          <ArrowLeft size={15} /> Staff sign-in
        </Link>
        <div className="mt-7 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#1A3353]">
          <ShieldCheck size={22} aria-hidden="true" />
        </div>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-[#8A6D3B]">One-time workspace setup</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Create your admin login</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Create the email and password you will use to sign in. After email confirmation, this account can claim
          first-administrator access if its email is authorized by the deployment.
        </p>
        {isAuthenticated ? (
          <>
            <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              Signed in as <strong>{user?.email || 'your Buzzer account'}</strong>
            </div>
            <form onSubmit={event => void handleSubmit(event)} className="mt-5 space-y-5">
              <label className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={event => setAcknowledged(event.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                />
                <span>I understand this account becomes the initial superadmin and can manage staff and platform operations.</span>
              </label>
              {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
              <button
                type="submit"
                disabled={!acknowledged || isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A3353] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#24436A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting && <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />}
                {isSubmitting ? 'Setting up admin access…' : 'Claim first-admin access'}
              </button>
            </form>
            <button
              type="button"
              onClick={() => void signOut()}
              className="mt-4 w-full text-center text-sm font-medium text-slate-500 underline-offset-4 hover:text-[#1A3353] hover:underline"
            >
              Sign out and create different credentials
            </button>
          </>
        ) : (
          <>
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
              Before creating credentials, the deployment must temporarily authorize this exact email with
              {' '}<code>INITIAL_SUPERADMIN_EMAIL</code>. Otherwise, the account can be created but cannot become an administrator.
            </p>
            <form onSubmit={event => void handleCredentialSubmit(event)} className="mt-5 space-y-4">
              {credentialMode === 'create' && (
                <label className="block space-y-2 text-sm font-medium">
                  <span>Your name</span>
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={event => setName(event.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#1A3353] focus:ring-4 focus:ring-[#1A3353]/10"
                  />
                </label>
              )}
              <label className="block space-y-2 text-sm font-medium">
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#1A3353] focus:ring-4 focus:ring-[#1A3353]/10"
                />
              </label>
              <label className="block space-y-2 text-sm font-medium">
                <span>Password</span>
                <input
                  type="password"
                  autoComplete={credentialMode === 'create' ? 'new-password' : 'current-password'}
                  minLength={credentialMode === 'create' ? 8 : undefined}
                  required
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#1A3353] focus:ring-4 focus:ring-[#1A3353]/10"
                />
              </label>
              {credentialMode === 'create' && (
                <label className="block space-y-2 text-sm font-medium">
                  <span>Confirm password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={passwordConfirmation}
                    onChange={event => setPasswordConfirmation(event.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#1A3353] focus:ring-4 focus:ring-[#1A3353]/10"
                  />
                </label>
              )}
              {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A3353] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#24436A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting && <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />}
                {isSubmitting
                  ? 'Please wait…'
                  : credentialMode === 'create' ? 'Create admin login credentials' : 'Sign in to finish setup'}
              </button>
            </form>
            <button
              type="button"
              onClick={() => {
                setCredentialMode(current => current === 'create' ? 'signin' : 'create');
                setError('');
                setNotice('');
              }}
              className="mt-4 w-full text-center text-sm font-medium text-[#1A3353] underline-offset-4 hover:underline"
            >
              {credentialMode === 'create' ? 'Already created your credentials? Sign in' : 'Need to create credentials? Create them here'}
            </button>
          </>
        )}
        {!isAuthenticated && (
          <p className="mt-5 text-xs leading-5 text-slate-500">
            Your password is handled by Supabase Auth and is never stored by the Buzzer server. Email verification is required before first-admin access can be claimed.
          </p>
        )}
      </section>
    </main>
  );
};

export default AdminBootstrapPage;
