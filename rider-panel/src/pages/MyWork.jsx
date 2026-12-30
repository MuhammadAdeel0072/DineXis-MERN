import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Calendar, Clock, Wallet } from 'lucide-react';
import api from '../services/api';
import { Card, Field, LoadError, Loading, Pairs } from '../components/ui';
import { dayText, monthText } from '../utils/dates';
import { rupees } from '../utils/order';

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
  const { t } = useTranslation();
  const hoursText = (minutes) => t('{{h}} h {{m}} min', { h: Math.floor(minutes / 60), m: minutes % 60 });
  const between = (from, to) => t('{{from}} to {{to}}', { from, to });
  const [data, setData] = useState(null);
  const [lists, setLists] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState({ from: '', to: '', reason: '' });
  const [pin, setPin] = useState(null); // null: not being changed
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => {
    api.get('/work/me').then((res) => { setData(res.data); setError(null); }).catch((err) => setError(err.response?.data?.message || ''));
    // Refused while on leave: there is nothing to tick then.
    api.get('/checklists').then((res) => setLists(res.data.checklists)).catch(() => setLists([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (work, done) => {
    if (busy) return;
    setBusy(true);
    try { await work(); if (done) toast.success(done); load(); } catch (err) { say(err, t('Could not save. Please try again.')); } finally { setBusy(false); }
  };
  const askLeave = (event) => {
    event.preventDefault();
    run(async () => { await api.post('/work/me/leave', { ...leave, to: leave.to || leave.from }); setLeave({ from: '', to: '', reason: '' }); setAsking(false); }, t('Request sent'));
  };
  const savePin = (event) => {
    event.preventDefault();
    run(async () => { await api.put('/work/me/pin', { pin }); setPin(null); }, t('PIN saved'));
  };
  const getSlip = async (month) => {
    try {
      const res = await api.get(`/work/me/slips/${month}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      Object.assign(document.createElement('a'), { href: url, download: `pay-slip-${month}.pdf` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { toast.error(t('The pay slip could not be downloaded.')); }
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
  const title = <h1 className="dx-title">{t('My work')}</h1>;
  if (!data) return <>{title}{error !== null ? <LoadError title={t('Your page could not be loaded')} message={error || t('Check your connection and try again.')} onRetry={load} /> : <Loading label={t('Loading your work')} count={2} />}</>;
  if (!data.staff) return <>{title}<Card title={t('Not on the staff list')}><p className="text-soft">{t('Shifts, hours and leave appear here for people on the staff list.')}</p></Card>{checklists}</>;

  return (
    <>
      {title}
      {error !== null && <LoadError title={t('Your page could not be brought up to date')} message={error || t('Check your connection and try again.')} onRetry={load} />}
      <div className="space-y-4 min-w-0">
        <Card title={t('My next shifts')}>
          {data.shifts.length === 0 ? <p className="text-soft">{t('No shifts are published yet.')}</p> : (
            <ul>{data.shifts.map((s) => <Row key={s._id} icon={Clock} title={<>{s.day === data.today ? t('Today') : dayText(s.day)}, <span className="whitespace-nowrap">{between(s.from, s.to)}</span></>} text={s.note} end={s.day === data.today && <span className="dx-badge dx-badge-success">{t('Today')}</span>} />)}</ul>
          )}
        </Card>
        <Card title={t('This month')}>
          <Pairs rows={[[t('Days worked'), data.totals.days], [t('Hours'), hoursText(data.totals.minutes), true]]} />
          {data.days.length > 0 && (
            <details className="mt-3"><summary className="dx-link">{t('Day by day')}</summary>
              <ul className="divide-y divide-line text-[15px]">{data.days.map((d) => <li key={d.day} className="py-2.5 flex flex-wrap justify-between gap-x-4"><span className="text-soft">{dayText(d.day)}</span><span className="font-semibold">{d.entries.map((e) => between(e.from, e.to || t('now'))).join(', ')}</span></li>)}</ul>
            </details>
          )}
          <p className="dx-hint">{t('Something wrong? Ask your manager to correct it.')}</p>
        </Card>
        <Card title={t('Leave')}>
          <ul>
            {data.leave.map((l) => (
              <Row key={l._id} icon={Calendar} title={l.from === l.to ? dayText(l.from) : between(dayText(l.from), dayText(l.to))} text={`${l.status === 'approved' ? (l.paid ? t('Approved, paid') : t('Approved, not paid')) : t(LEAVE[l.status])}${l.answer ? `: ${l.answer}` : ''}`}
                end={l.status === 'pending' && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/work/me/leave/${l._id}/cancel`), t('Request taken back'))} className="dx-btn-ghost dx-small">{t('Take back')}</button>} />
            ))}
            {!asking && <Row icon={Calendar} title={data.leave.length ? t('Need more time off?') : t('Nothing asked for')} end={<button type="button" onClick={() => setAsking(true)} className="dx-btn-ghost dx-small">{t('Ask for leave')}</button>} />}
          </ul>
          {asking && (
            <form onSubmit={askLeave} className="dx-rise space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('First day')} type="date" required min={data.today} value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} />
                <Field label={t('Last day')} type="date" min={leave.from || data.today} value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} />
              </div>
              <Field label={t('Reason (optional)')} maxLength={300} value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} />
              <div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => setAsking(false)} className="dx-btn-ghost">{t('Back')}</button><button type="submit" disabled={busy} className="dx-btn-primary">{t('Ask for leave')}</button></div>
            </form>
          )}
        </Card>
        {checklists}
        <Card title={t('Pay slips')}>
          {data.slips.length === 0 ? <p className="text-soft">{t('Your pay slips appear here once the owner has approved them.')}</p> : (
            <ul>{data.slips.map((s) => <Row key={s.month} icon={Wallet} title={monthText(s.month)} text={`${rupees(s.net)}, ${s.due > 0 ? t('{{amount}} still to come', { amount: rupees(s.due) }) : t('paid')}`} end={<button type="button" onClick={() => getSlip(s.month)} aria-label={t('Pay slip of {{month}}', { month: monthText(s.month) })} className="dx-btn-ghost dx-small">PDF</button>} />)}</ul>
          )}
        </Card>
        {pin === null ? <button type="button" onClick={() => setPin('')} className="dx-link w-full">{data.staff.hasPin ? t('Change my clock PIN') : t('Choose a clock PIN')}</button> : (
          <Card title={t('My clock PIN')}>
            <form onSubmit={savePin} className="space-y-4">
              <Field label={t('New PIN, 4 to 6 digits')} type="password" dir="ltr" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value)} />
              <div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => setPin(null)} className="dx-btn-ghost">{t('Back')}</button><button type="submit" disabled={busy} className="dx-btn-primary">{t('Save PIN')}</button></div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
};

export default MyWork;
