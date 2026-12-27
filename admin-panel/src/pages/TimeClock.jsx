import { useEffect, useState } from 'react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';

const time = (value) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** One screen for everyone: choose your name, enter your PIN. */
const TimeClock = () => {
  const { data, error, load } = useLoad('/work/clock', 'The time clock could not be loaded.');
  const { busy, save } = useSave();
  const [person, setPerson] = useState(null);
  const [pin, setPin] = useState('');
  useEffect(() => { const timer = setInterval(load, 60000); return () => clearInterval(timer); }, [load]);
  const close = () => { setPerson(null); setPin(''); };
  const submit = (event) => {
    event.preventDefault();
    const action = person.since ? 'out' : 'in';
    // A wrong PIN is cleared, so the next try starts empty.
    save(() => api.post('/work/clock', { staffId: person._id, pin, action }).catch((err) => { setPin(''); throw err; }), `${person.name} clocked ${action}`, () => { close(); load(); });
  };
  return (
    <div className="space-y-6">
      <PageTitle title="Time clock">Choose your name when you arrive and when you leave.</PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.people.length === 0 ? <p className="dx-empty">No active staff yet.</p> : (
        <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {data.people.map((p) => (
            <li key={p._id}>
              <button type="button" onClick={() => setPerson(p)} className={`w-full h-full min-h-[88px] rounded-2xl border p-4 text-left ${p.since ? 'border-gold/40 bg-gold/10' : 'border-white/10 hover:border-white/30'}`}>
                <span className="block font-bold text-soft-white break-words">{p.name}</span>
                <span className="block text-sm text-muted">{p.role}</span>
                <span className={`block text-sm mt-1 ${p.since ? 'text-gold font-semibold' : 'text-muted'}`}>{p.since ? `Here since ${time(p.since)}` : p.hasPin ? 'Not clocked in' : 'No PIN yet'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {person && (
        <Dialog title={person.name} onClose={close}>
          {person.hasPin ? (
            <form onSubmit={submit} className="space-y-4">
              <Field id="clock-pin" label="PIN"><input id="clock-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} required data-autofocus value={pin} onChange={(e) => setPin(e.target.value)} className="dx-input text-2xl tracking-[0.5em] text-center" /></Field>
              <button type="submit" disabled={busy || pin.length < 4} className="dx-btn-primary w-full">{busy ? 'Saving…' : person.since ? 'Clock out' : 'Clock in'}</button>
            </form>
          ) : <p className="text-soft-white">{person.name} has no PIN yet. A manager can set one under Hours.</p>}
        </Dialog>
      )}
    </div>
  );
};

export default TimeClock;
