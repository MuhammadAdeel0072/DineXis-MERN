import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageTitle from '../components/PageTitle';
import { Card, Field, Item, LoadError, Pairs } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { personName } from '../utils/moneyText';

const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthText = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const hoursText = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;
const LEAVE = { pending: 'Waiting for an answer', refused: 'Refused', cancelled: 'Taken back' };
const say = (err, fallback) => toast.error(err.response?.data?.message || fallback);

/** My shifts, hours, leave, pay slips and today's lists. The same page in every staff app. */
const MyWork = () => {
  const { user } = useAuth();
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
    <div className="space-y-[22px]">
      <PageTitle title="My work">{[personName(user), user?.role === 'admin' ? 'Owner' : user?.role && user.role[0].toUpperCase() + user.role.slice(1)].filter(Boolean).join(' · ')}</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!data ? !error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div> : (
        <div className="grid md:grid-cols-2 gap-5 items-start">
          <div className="space-y-5 min-w-0">
            {!data.staff && <Card title="Not on the staff list"><p className="text-soft">Shifts, hours and leave appear here for people on the staff list.</p></Card>}
            {data.staff && (
              <Card title="My next shifts">
                {data.shifts.length === 0 ? <p className="text-soft">No shifts are published yet.</p> : (
                  <ul className="divide-y divide-line -my-3">{data.shifts.map((s) => (
                    <li key={s._id}><Item icon={Clock} title={`${s.day === data.today ? 'Today' : dayText(s.day)}, ${s.from} to ${s.to}`} end={s.day === data.today && <span className="dx-badge dx-badge-success">Today</span>}>{s.note}</Item></li>
                  ))}</ul>
                )}
              </Card>
            )}
            {lists.map((list) => (
              <Card key={list._id} title={list.name}>
                <ul>{list.items.map((item) => (
                  <li key={item._id}><label className="flex items-start gap-3 min-h-11 py-2 text-[15px]">
                    <input type="checkbox" disabled={busy} checked={Boolean(item.done)} onChange={() => run(() => api.post(`/checklists/${list._id}/items/${item._id}/tick`, { done: !item.done }))} className="w-6 h-6 shrink-0" />
                    <span className="min-w-0 dx-break">{item.text}{item.done && <span className="block text-[13px] text-soft">{item.done.by}</span>}</span>
                  </label></li>
                ))}</ul>
              </Card>
            ))}
            {data.staff && (
              <Card title="Leave">
                {data.leave.length === 0 ? <Item icon={CalendarDays} title="No leave asked for" className="!pt-0" /> : (
                  <ul className="divide-y divide-line -mt-3 mb-4">{data.leave.map((l) => (
                    <li key={l._id}><Item icon={CalendarDays} title={l.from === l.to ? dayText(l.from) : `${dayText(l.from)} to ${dayText(l.to)}`} end={l.status === 'pending' && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/work/me/leave/${l._id}/cancel`), 'Request taken back')} className="dx-btn-ghost dx-small">Take back</button>}>
                      {l.status === 'approved' ? `Approved, ${l.paid ? 'paid' : 'not paid'}` : LEAVE[l.status]}{l.answer && `: ${l.answer}`}</Item></li>
                  ))}</ul>
                )}
                <form onSubmit={askLeave} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="First day" type="date" required min={data.today} value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} />
                    <Field label="Last day" type="date" min={leave.from || data.today} value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} />
                  </div>
                  <Field label="Reason (optional)" maxLength={300} value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} />
                  <button type="submit" disabled={busy} className="dx-btn-ghost">Ask for leave</button>
                </form>
              </Card>
            )}
          </div>
          {data.staff && (
            <div className="space-y-5 min-w-0">
              <Card title="My hours this month">
                <Pairs rows={[['Days worked', String(data.totals.days)], ['Hours', hoursText(data.totals.minutes), true]]} />
                {data.days.length > 0 && <details className="mt-2"><summary className="dx-link !text-sm">Day by day</summary>
                  <Pairs className="mt-2" rows={data.days.map((d) => [dayText(d.day), d.entries.map((e) => `${e.from} to ${e.to || 'now'}`).join(', ')])} /></details>}
                <p className="dx-hint">Something wrong? Ask your manager to correct it.</p>
              </Card>
              <Card title="Pay slips">
                {data.slips.length === 0 ? <p className="text-soft">Your pay slips appear here once the owner has approved them.</p> : (
                  <ul className="divide-y divide-line -my-3">{data.slips.map((s) => (
                    <li key={s.month}><Item icon={Wallet} title={monthText(s.month)} end={<button type="button" onClick={() => getSlip(s.month)} aria-label={`Pay slip of ${monthText(s.month)}`} className="dx-btn-ghost dx-small">PDF</button>}>{rupees(s.net)}, {s.due > 0 ? `${rupees(s.due)} still to come` : 'paid'}</Item></li>
                  ))}</ul>
                )}
              </Card>
              <Card title="My clock PIN">
                <form onSubmit={savePin} className="space-y-4">
                  <Field label={`${data.staff.hasPin ? 'New PIN' : 'Choose a PIN'}, 4 to 6 digits`} type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value)} />
                  <button type="submit" disabled={busy} className="dx-btn-ghost">{data.staff.hasPin ? 'Change my clock PIN' : 'Save PIN'}</button>
                </form>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MyWork;
