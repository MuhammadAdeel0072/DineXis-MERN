import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Calendar, Clock, Wallet } from 'lucide-react';
import api from '../services/api';
import { Card, Field, LoadError, Loading, Pairs } from '../components/ui';

const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthText = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const hoursText = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;
const LEAVE = { pending: 'Waiting for an answer', refused: 'Refused', cancelled: 'Taken back' };
const say = (err, fallback) => toast.error(err.response?.data?.message || fallback);

const Row = ({ icon: Icon, title, text, end }) => (
  <li className="flex flex-wrap items-center gap-3.5 py-3">
    <span className="dx-tile"><Icon className="w-5 h-5" aria-hidden="true" /></span>
    <div className="flex-1 min-w-[9rem]"><p className="font-semibold dx-break">{title}</p>{text && <p className="text-sm text-soft dx-break">{text}</p>}</div>
    {end}
  </li>
);

/** My shifts, hours, leave, pay slips and today's lists. */
const MyWork = () => {
  const [data, setData] = useState(null);
  const [lists, setLists] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState({ from: '', to: '', reason: '' });
  const [pin, setPin] = useState('');
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => {
    api.get('/work/me').then((res) => { setData(res.data); setError(''); }).catch((err) => setError(err.response?.data?.message || 'Your page could not be loaded.'));
    // Refused while on leave: there is nothing to tick then.
    api.get('/checklists').then((res) => setLists(res.data.checklists)).catch(() => setLists([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (work, done) => {
    if (busy) return;
    setBusy(true);
    try { await work(); if (done) toast.success(done); load(); } catch (err) { say(err, 'Could not save. Please try again.'); } finally { setBusy(false); }
  };
  const askLeave = (event) => {
    event.preventDefault();
    run(async () => { await api.post('/work/me/leave', { ...leave, to: leave.to || leave.from }); setLeave({ from: '', to: '', reason: '' }); setAsking(false); }, 'Request sent');
  };
  const savePin = (event) => {
    event.preventDefault();
    run(async () => { await api.put('/work/me/pin', { pin }); setPin(''); }, 'PIN saved');
  };
  const getSlip = async (month) => {
    try {
      const res = await api.get(`/work/me/slips/${month}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      Object.assign(document.createElement('a'), { href: url, download: `pay-slip-${month}.pdf` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { toast.error('The pay slip could not be downloaded.'); }
  };

  const checklists = lists.map((list) => (
    <Card key={list._id} title={list.name}>
      <ul>{list.items.map((item) => (
        <li key={item._id}><label className="flex items-center gap-3.5 min-h-14 py-1.5 cursor-pointer">
          <input type="checkbox" disabled={busy} checked={Boolean(item.done)} onChange={() => run(() => api.post(`/checklists/${list._id}/items/${item._id}/tick`, { done: !item.done }))} className="dx-check" />
          <span className="dx-text dx-break">{item.text}{item.done && <span className="block text-sm text-soft">{item.done.by}</span>}</span>
        </label></li>
      ))}</ul>
    </Card>
  ));
  const title = <h1 className="sr-only">My work</h1>;
  if (!data) return <>{title}{error ? <LoadError title="Your page could not be loaded" message={error} onRetry={load} /> : <Loading label="Loading your work" count={2} />}</>;
  if (!data.staff) return <>{title}<Card title="Not on the staff list"><p className="text-soft">Shifts, hours and leave appear here for people on the staff list.</p></Card>{checklists}</>;

  return (
    <>
      {title}
      {error && <LoadError title="Your page could not be brought up to date" message={error} onRetry={load} />}
      <div className="grid gap-4 items-start lg:grid-cols-2">
        <div className="space-y-4 min-w-0">
          <Card title="My next shifts">
            {data.shifts.length === 0 ? <p className="text-soft">No shifts are published yet.</p> : (
              <ul>{data.shifts.map((s) => <Row key={s._id} icon={Clock} title={<>{s.day === data.today ? 'Today' : dayText(s.day)}, <span className="whitespace-nowrap">{s.from} to {s.to}</span></>} text={s.note} end={s.day === data.today && <span className="dx-badge dx-badge-success">Today</span>} />)}</ul>
            )}
          </Card>
          <Card title="Leave">
            <ul>
              {data.leave.map((l) => (
                <Row key={l._id} icon={Calendar} title={l.from === l.to ? dayText(l.from) : `${dayText(l.from)} to ${dayText(l.to)}`} text={`${l.status === 'approved' ? `Approved, ${l.paid ? 'paid' : 'not paid'}` : LEAVE[l.status]}${l.answer ? `: ${l.answer}` : ''}`}
                  end={l.status === 'pending' && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/work/me/leave/${l._id}/cancel`), 'Request taken back')} className="dx-btn-ghost dx-small">Take back</button>} />
              ))}
              {!asking && <Row icon={Calendar} title={data.leave.length ? 'Need more time off?' : 'Nothing asked for'} end={<button type="button" onClick={() => setAsking(true)} className="dx-btn-ghost dx-small">Ask for leave</button>} />}
            </ul>
            {asking && (
              <form onSubmit={askLeave} className="dx-rise space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="First day" type="date" required min={data.today} value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} />
                  <Field label="Last day" type="date" min={leave.from || data.today} value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} />
                </div>
                <Field label="Reason (optional)" maxLength={300} value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} />
                <div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => setAsking(false)} className="dx-btn-ghost">Back</button><button type="submit" disabled={busy} className="dx-btn-primary">Ask for leave</button></div>
              </form>
            )}
          </Card>
          <Card title="My clock PIN">
            <form onSubmit={savePin} className="space-y-4">
              <Field label={`${data.staff.hasPin ? 'New PIN' : 'Choose a PIN'}, 4 to 6 digits`} type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value)} />
              <button type="submit" disabled={busy} className="dx-btn-ghost w-full">Save PIN</button>
            </form>
          </Card>
        </div>
        <div className="space-y-4 min-w-0">
          {checklists}
          <Card title="This month">
            <Pairs rows={[['Days worked', data.totals.days], ['Hours', hoursText(data.totals.minutes), true]]} />
            {data.days.length > 0 && (
              <details className="mt-3"><summary className="dx-link">Day by day</summary>
                <ul className="divide-y divide-line text-[15px]">{data.days.map((d) => <li key={d.day} className="py-2.5 flex flex-wrap justify-between gap-x-4"><span className="text-soft">{dayText(d.day)}</span><span className="font-semibold">{d.entries.map((e) => `${e.from} to ${e.to || 'now'}`).join(', ')}</span></li>)}</ul>
              </details>
            )}
            <p className="dx-hint">Something wrong? Ask your manager to correct it.</p>
          </Card>
          <Card title="Pay slips">
            {data.slips.length === 0 ? <p className="text-soft">Your pay slips appear here once the owner has approved them.</p> : (
              <ul>{data.slips.map((s) => <Row key={s.month} icon={Wallet} title={monthText(s.month)} text={`${rupees(s.net)}, ${s.due > 0 ? `${rupees(s.due)} still to come` : 'paid'}`} end={<button type="button" onClick={() => getSlip(s.month)} aria-label={`Pay slip of ${monthText(s.month)}`} className="dx-btn-ghost dx-small">PDF</button>} />)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
};

export default MyWork;
