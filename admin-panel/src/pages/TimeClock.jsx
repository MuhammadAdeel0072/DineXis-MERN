import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import Dialog from '../components/Dialog';
import Logo from '../components/Logo';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { firstPage } from '../utils/pageAccess';
import { LoadError, Loading } from '../components/stock/parts';

const time = (value) => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The PIN can be typed or pressed. Only the number of digits is shown. */
const PinPad = ({ person, pin, setPin, busy, onSubmit }) => {
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, [person._id]);
  if (!person.hasPin) return <p>{person.name} has no PIN yet. A manager can set one under Hours.</p>;
  const key = 'min-h-[60px] lg:min-h-[76px] rounded-3xl bg-tint dx-num transition duration-200 hover:bg-peach active:scale-[0.97]';
  return (
    <form onSubmit={onSubmit}>
      <div className="relative h-14 mb-4 flex items-center justify-center gap-3.5 rounded-2xl focus-within:outline-3 focus-within:outline-info">
        {[...Array(Math.max(4, pin.length)).keys()].map((n) => <span key={n} aria-hidden="true" className={`w-5 h-5 rounded-full ${n < pin.length ? 'bg-ink' : 'bg-sand'}`} />)}
        <input ref={input} aria-label="PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={6} required data-autofocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="absolute inset-0 w-full h-full opacity-0" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} type="button" onClick={() => setPin((pin + n).slice(0, 6))} className={key}>{n}</button>)}
        <button type="button" onClick={() => setPin('')} className={`${key} !text-base !font-sans !font-bold`}>Clear</button>
        <button type="button" onClick={() => setPin(`${pin}0`.slice(0, 6))} className={key}>0</button>
        <button type="submit" disabled={busy || pin.length < 4} className={`${key} !bg-brand text-on-brand !text-base !font-sans !font-bold disabled:opacity-50`}>{busy ? 'Saving…' : person.since ? 'Clock out' : 'Clock in'}</button>
      </div>
    </form>
  );
};

/** One screen for everyone: choose your name, enter your PIN. */
const TimeClock = () => {
  const { data, error, load } = useLoad('/work/clock', 'The time clock could not be loaded.');
  const { busy, save } = useSave();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [person, setPerson] = useState(null);
  const [beside, setBeside] = useState(true); // the keys stand beside the names on a wide screen
  const [pin, setPin] = useState('');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(load, 60000); return () => clearInterval(timer); }, [load]);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 5000); return () => clearInterval(timer); }, []);
  const close = () => { setPerson(null); setPin(''); };
  const choose = (p) => { setBeside(window.matchMedia('(min-width: 1024px)').matches); setPin(''); setPerson(p); };
  const submit = (event) => {
    event.preventDefault();
    const action = person.since ? 'out' : 'in';
    // A wrong PIN is cleared, so the next try starts empty.
    save(() => api.post('/work/clock', { staffId: person._id, pin, action }).catch((err) => { setPin(''); throw err; }), `${person.name} clocked ${action}`, () => { close(); load(); });
  };
  const pad = person && <PinPad person={person} pin={pin} setPin={setPin} busy={busy} onSubmit={submit} />;
  return (
    <main className="min-h-dvh bg-page text-ink p-5 md:p-10 lg:p-16 lg:flex lg:items-start lg:gap-14">
      <div className="flex-1 min-w-0 space-y-6">
        <div className="flex items-center justify-between gap-4"><Logo /><button type="button" onClick={() => navigate(can('owner') ? '/' : firstPage(can))} className="dx-link">Close</button></div>
        <div>
          <h1 className="sr-only">Time clock</h1>
          <p className="font-head font-extrabold text-[2.75rem] lg:text-[4rem] leading-none tracking-[-0.02em]">{time(now)}</p>
          <p className="text-soft md:text-lg mt-3">Choose your name when you arrive and when you leave.</p>
        </div>
        <LoadError error={error} load={load} />
        {!data ? !error && <Loading /> : data.people.length === 0 ? <p className="dx-card dx-empty">No active staff yet.</p> : (
          <ul className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
            {data.people.map((p) => (
              <li key={p._id}>
                <button type="button" onClick={() => choose(p)} aria-pressed={person?._id === p._id} className={`w-full h-full min-h-[112px] lg:min-h-[140px] rounded-[28px] border p-4 text-center transition duration-200 ${person?._id === p._id ? 'bg-peach border-rust outline-1 outline-rust' : 'bg-card border-line hover:bg-tint'}`}>
                  <span className="block dx-h2 dx-break">{p.name}</span>
                  <span className={`block text-[15px] mt-1.5 ${p.since ? 'text-ok font-semibold' : 'text-soft'}`}>{p.since ? `Here since ${time(p.since)}` : p.hasPin ? 'Not clocked in' : 'No PIN yet'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <section aria-label="PIN" className="hidden lg:block w-[380px] shrink-0 rounded-[32px] bg-card shadow-float p-8">
        {person && beside ? <><h2 className="dx-h3 text-center">{person.name}, enter your PIN</h2>{pad}</> : <p className="py-24 text-center text-soft">Choose your name first.</p>}
      </section>
      {person && !beside && <Dialog title={person.name} onClose={close}>{pad}</Dialog>}
    </main>
  );
};

export default TimeClock;
