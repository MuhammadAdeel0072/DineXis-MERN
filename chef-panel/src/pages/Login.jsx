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
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await login(form.email, form.password);
      navigate('/orders');
    } catch (err) {
      setError(err.response?.data?.message || (err.isAxiosError ? 'No connection. Please try again.' : err.message));
    } finally { setBusy(false); }
  };

  return (
    <main className="relative min-h-dvh grid lg:grid-cols-[560px_1fr]">
      <ThemeButton className="!absolute top-[calc(1.25rem+env(safe-area-inset-top))] right-5 z-10" />
      <form onSubmit={submit} className="w-full max-w-[560px] mx-auto flex flex-col justify-center gap-5 px-5 py-10 md:p-14">
        <Logo className="text-[1.75rem]" />
        <h1 className="dx-huge">Kitchen sign in</h1>
        <Field label="Email" type="email" required autoComplete="username" value={form.email} onChange={set('email')} />
        <Field label="Password" type="password" required autoComplete="current-password" value={form.password} onChange={set('password')} />
        {error && <Notice kind="error">{error}</Notice>}
        <button type="submit" disabled={busy} aria-busy={busy} className="dx-btn-primary dx-big">{busy ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/setup-account" className="dx-link">First time here? Set up your account</Link>
      </form>
      <div aria-hidden="true" className="hidden lg:flex items-center justify-center bg-peach overflow-hidden"><img src={karahi} alt="" width="580" height="580" className="w-[580px] h-auto" /></div>
    </main>
  );
};

export default Login;
