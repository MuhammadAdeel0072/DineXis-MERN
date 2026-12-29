import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import { useAuth } from '../hooks/useAuth';

const messageOf = (err) => err.response?.data?.message || 'This did not work. Please try again.';
const keepToken = (token) => { localStorage.setItem('dinexis_token', token); socket.disconnect(); socket.connect(); };

const CodeField = ({ value, onChange, label = 'Code from the app', recovery }) => (
  <div>
    <label htmlFor="two-step-code" className="dx-label">{label}</label>
    <input id="two-step-code" required autoComplete="one-time-code" inputMode={recovery ? undefined : 'numeric'} maxLength={recovery ? 24 : 7} value={value} onChange={(e) => onChange(e.target.value)} className="dx-input" />
  </div>
);
const PasswordField = ({ value, onChange }) => (
  <div>
    <label htmlFor="two-step-password" className="dx-label">Your password</label>
    <input id="two-step-password" type="password" required autoComplete="current-password" value={value} onChange={(e) => onChange(e.target.value)} className="dx-input" />
  </div>
);

/** Two-step sign-in. `forced`: an owner who must set it up before anything else. */
const Security = ({ forced = false }) => {
  const { logout, refresh } = useAuth();
  const [state, setState] = useState(null);
  const [setup, setSetup] = useState(null); // { secret, qr }
  const [codes, setCodes] = useState(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get('/auth/two-step').then((res) => { setState(res.data); setError(''); }).catch((err) => setError(messageOf(err)));
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = (work) => async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { await work(); setPassword(''); setCode(''); } catch (err) { setError(messageOf(err)); } finally { setBusy(false); }
  };
  const start = run(async () => setSetup((await api.post('/auth/two-step/start', { password })).data));
  const confirm = run(async () => {
    const { data } = await api.post('/auth/two-step/confirm', { code });
    keepToken(data.token);
    setSetup(null);
    setCodes(data.recoveryCodes);
  });
  const stop = run(async () => { await api.post('/auth/two-step/stop', { password, code }); toast.success('Two-step sign-in is off'); load(); });
  const finish = () => { setCodes(null); load(); refresh(); };

  return (
    <div className={forced ? 'min-h-dvh bg-charcoal p-4 sm:p-10' : ''}>
      <div className="max-w-xl mx-auto space-y-6 min-w-0">
        <header className="space-y-2">
          <h1 className="text-3xl font-serif font-black text-soft-white tracking-tighter">Two-step sign-in</h1>
          <p className="text-sm text-muted">Signing in then needs your password and a code from an app on your phone, such as Google Authenticator. Someone who learns your password cannot get in with it.</p>
          {forced && <p className="text-sm text-soft-white">Owners must set this up before using DineXis.</p>}
        </header>
        {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p>{!state && <button type="button" onClick={load} className="dx-btn dx-btn-ghost shrink-0">Retry</button>}</div>}
        {!state && !error && <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading…</span></div>}

        {codes && (
          <section aria-label="Recovery codes" className="dx-card space-y-4">
            <h2 className="text-lg font-bold text-soft-white">Write down these codes now</h2>
            <p className="text-sm text-muted">Each one signs you in once if you lose your phone. They are not shown again. Keep them on paper, away from this computer.</p>
            <ul className="grid sm:grid-cols-2 gap-2 text-soft-white tabular-nums">{codes.map((c) => <li key={c} className="break-all">{c}</li>)}</ul>
            <button type="button" onClick={finish} className="dx-btn-primary w-full sm:w-auto">I have written them down</button>
          </section>
        )}

        {!codes && state && !state.on && !state.available && <p className="dx-empty">Two-step sign-in is not ready on this server. Ask the person who runs it to set INTEGRATIONS_KEY.</p>}
        {!codes && state && !state.on && state.available && !setup && (
          <form onSubmit={start} className="dx-card space-y-4">
            <PasswordField value={password} onChange={setPassword} />
            <button type="submit" disabled={busy} className="dx-btn-primary w-full sm:w-auto">Set it up</button>
          </form>
        )}
        {!codes && setup && (
          <form onSubmit={confirm} className="dx-card space-y-4">
            <p className="text-sm text-soft-white">Scan this picture with the app, then enter the code it shows.</p>
            <img src={setup.qr} alt="Picture to scan with your authenticator app" width="220" height="220" className="rounded-xl bg-white p-2" />
            <p className="text-sm text-muted">If you cannot scan it, enter this key in the app: <span className="text-soft-white break-all">{setup.secret}</span></p>
            <CodeField value={code} onChange={setCode} />
            <button type="submit" disabled={busy} className="dx-btn-primary w-full sm:w-auto">Turn on</button>
          </form>
        )}
        {!codes && state?.on && (
          <section aria-label="Two-step sign-in is on" className="dx-card space-y-4">
            <p className="text-soft-white">It is on. You have {state.recoveryLeft} recovery {state.recoveryLeft === 1 ? 'code' : 'codes'} left.</p>
            {state.required ? <p className="text-sm text-muted">Owners need it, so turning it off means setting it up again, for example on a new phone.</p> : null}
            <form onSubmit={stop} className="space-y-4">
              <PasswordField value={password} onChange={setPassword} />
              <CodeField value={code} onChange={setCode} label="Code from the app, or a recovery code" recovery />
              <button type="submit" disabled={busy} className="dx-btn dx-btn-ghost w-full sm:w-auto">Turn off</button>
            </form>
          </section>
        )}
        {forced && !codes && <button type="button" onClick={logout} className="dx-btn dx-btn-ghost">Sign out</button>}
      </div>
    </div>
  );
};

export default Security;
