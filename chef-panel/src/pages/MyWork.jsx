import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';

const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthText = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const hoursText = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;
const LEAVE = { pending: 'Waiting for an answer', refused: 'Refused', cancelled: 'Taken back' };
const say = (err, fallback) => toast.error(err.response?.data?.message || fallback);

const Card = ({ title, children }) => (
  <section aria-label={title} className="dx-card space-y-3 min-w-0">
    <h2 className="text-lg font-bold text-soft-white">{title}</h2>
    {children}
  </section>
);

/** My shifts, hours, leave, pay slips and today's lists. The same page in every staff app. */
const MyWork = () => {
  const [data, setData] = useState(null);
  const [lists, setLists] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState({ from: '', to: '', reason: '' });
  const [pin, setPin] = useState('');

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
    run(async () => { await api.post('/work/me/leave', { ...leave, to: leave.to || leave.from }); setLeave({ from: '', to: '', reason: '' }); }, 'Request sent');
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

  return (
    <div className="space-y-6 max-w-5xl mx-auto min-w-0">
      <h1 className="text-3xl font-serif font-black text-soft-white tracking-tighter">My work</h1>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn dx-btn-ghost shrink-0">Retry</button></div>}
      {!data ? !error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div> : (
        <div className="grid md:grid-cols-2 gap-6 items-start">
          {!data.staff && <Card title="Not on the staff list"><p className="text-sm text-muted">Shifts, hours and leave appear here for people on the staff list.</p></Card>}
          {data.staff && (
            <Card title="My next shifts">
              {data.shifts.length === 0 ? <p className="text-sm text-muted">No shifts are published yet.</p> : (
                <ul className="divide-y divide-white/5">{data.shifts.map((s) => (
                  <li key={s._id} className="py-2 flex flex-wrap justify-between gap-x-4 text-soft-white"><span>{s.day === data.today ? 'Today' : dayText(s.day)}</span><strong>{s.from} to {s.to}</strong>{s.note && <span className="basis-full text-sm text-muted break-words">{s.note}</span>}</li>
                ))}</ul>
              )}
            </Card>
          )}
          {lists.map((list) => (
            <Card key={list._id} title={list.name}>
              <ul>{list.items.map((item) => (
                <li key={item._id}><label className="flex items-start gap-3 min-h-[44px] py-2 text-soft-white">
                  <input type="checkbox" disabled={busy} checked={Boolean(item.done)} onChange={() => run(() => api.post(`/checklists/${list._id}/items/${item._id}/tick`, { done: !item.done }))} className="w-6 h-6 shrink-0 accent-[#d4af37]" />
                  <span className="min-w-0 break-words">{item.text}{item.done && <span className="block text-xs text-muted">{item.done.by}</span>}</span>
                </label></li>
              ))}</ul>
            </Card>
          ))}
          {data.staff && (
            <>
              <Card title="My hours this month">
                <p className="text-soft-white">{data.totals.days} {data.totals.days === 1 ? 'day' : 'days'}, {hoursText(data.totals.minutes)}</p>
                <ul className="divide-y divide-white/5 text-sm">{data.days.map((d) => (
                  <li key={d.day} className="py-2 flex flex-wrap justify-between gap-x-4"><span className="text-muted">{dayText(d.day)}</span><span className="text-soft-white">{d.entries.map((e) => `${e.from} to ${e.to || 'now'}`).join(', ')}</span></li>
                ))}</ul>
                <p className="text-xs text-muted">Something wrong? Ask your manager to correct it.</p>
              </Card>
              <Card title="Leave">
                {data.leave.length > 0 && <ul className="divide-y divide-white/5 text-sm">{data.leave.map((l) => (
                  <li key={l._id} className="py-2 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0"><p className="text-soft-white font-semibold">{l.from === l.to ? dayText(l.from) : `${dayText(l.from)} to ${dayText(l.to)}`}</p><p className="text-muted break-words">{l.status === 'approved' ? `Approved, ${l.paid ? 'paid' : 'not paid'}` : LEAVE[l.status]}{l.answer && `: ${l.answer}`}</p></div>
                    {l.status === 'pending' && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/work/me/leave/${l._id}/cancel`), 'Request taken back')} className="dx-btn dx-btn-ghost">Take back</button>}
                  </li>
                ))}</ul>}
                <form onSubmit={askLeave} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0"><label htmlFor="leave-from" className="dx-label">First day</label><input id="leave-from" type="date" required min={data.today} value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} className="dx-input" /></div>
                    <div className="min-w-0"><label htmlFor="leave-to" className="dx-label">Last day</label><input id="leave-to" type="date" min={leave.from || data.today} value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} className="dx-input" /></div>
                  </div>
                  <div><label htmlFor="leave-reason" className="dx-label">Reason (optional)</label><input id="leave-reason" maxLength={300} value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} className="dx-input" /></div>
                  <button type="submit" disabled={busy} className="dx-btn dx-btn-primary w-full">Ask for leave</button>
                </form>
              </Card>
              <Card title="Pay slips">
                {data.slips.length === 0 ? <p className="text-sm text-muted">Your pay slips appear here once the owner has approved them.</p> : (
                  <ul className="divide-y divide-white/5">{data.slips.map((s) => (
                    <li key={s.month} className="py-2 flex flex-wrap items-center justify-between gap-3"><div><p className="text-soft-white font-semibold">{monthText(s.month)}</p><p className="text-sm text-muted">{rupees(s.net)}, {s.due > 0 ? `${rupees(s.due)} still to come` : 'paid'}</p></div><button type="button" onClick={() => getSlip(s.month)} aria-label={`Pay slip of ${monthText(s.month)}`} className="dx-btn dx-btn-ghost">PDF</button></li>
                  ))}</ul>
                )}
              </Card>
              <Card title="My clock PIN">
                <form onSubmit={savePin} className="space-y-3">
                  <div><label htmlFor="my-pin" className="dx-label">{data.staff.hasPin ? 'New PIN' : 'Choose a PIN'}, 4 to 6 digits</label><input id="my-pin" type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value)} className="dx-input" /></div>
                  <button type="submit" disabled={busy} className="dx-btn dx-btn-ghost w-full">Save PIN</button>
                </form>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default MyWork;
