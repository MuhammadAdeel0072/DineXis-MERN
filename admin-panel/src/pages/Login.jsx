import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import karahi from '../assets/art/karahi.webp';
import Logo from '../components/Logo';
import ThemeButton from '../components/ThemeButton';
import { Field, Notice } from '../components/ui';
import { useAuth } from '../hooks/useAuth';

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await login(form.email, form.password, needsCode ? form.code : undefined);
      navigate('/');
    } catch (err) {
      if (err.response?.data?.reason === 'two_step' && !needsCode) { setNeedsCode(true); return; }
      setForm((old) => ({ ...old, code: '' }));
      setError(err.response?.data?.message || 'Sign in did not work. Check your connection and try again.');
    } finally { setBusy(false); }
  };

  return (
    <main className="relative min-h-dvh grid lg:grid-cols-[minmax(0,640px)_1fr]">
      <ThemeButton className="!absolute top-[calc(1.25rem+env(safe-area-inset-top))] right-5 z-10" />
      <form onSubmit={submit} className="w-full max-w-[640px] mx-auto flex flex-col justify-between gap-10 px-5 py-8 md:px-24 md:py-12">
        <Logo className="text-2xl" />
        <div className="space-y-5">
          <div><h1 className="dx-display">Restaurant sign in</h1><p className="text-lg text-soft mt-3">For owners, managers, cashiers and waiters.</p></div>
          <Field label="Email" type="email" required autoComplete="username" value={form.email} onChange={set('email')} />
          <Field label="Password" type="password" required autoComplete="current-password" value={form.password} onChange={set('password')} />
          {needsCode && <Field label="Code from your authenticator app" hint="Lost your phone? Enter one of your recovery codes." maxLength={24} required autoFocus autoComplete="one-time-code" value={form.code} onChange={set('code')} />}
          {error && <Notice kind="error">{error}</Notice>}
          <button type="submit" disabled={busy} aria-busy={busy} className="dx-btn-primary dx-big">{busy ? 'Signing in…' : 'Sign in'}</button>
          <Link to="/setup-account" className="dx-link">First time here? Set up your account</Link>
        </div>
        <p className="text-sm text-soft">Forgot your password? Ask the owner to invite you again.</p>
      </form>
      <div aria-hidden="true" className="hidden lg:flex items-center justify-center bg-peach overflow-hidden"><img src={karahi} alt="" width="700" height="700" className="w-[700px] h-auto" /></div>
    </main>
  );
};

export default Login;
