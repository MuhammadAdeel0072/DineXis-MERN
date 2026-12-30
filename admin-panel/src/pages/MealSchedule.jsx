import { useState } from 'react';
import api from '../services/api';
import PageTitle from '../components/PageTitle';
import { LoadError, Notice, Rows, Toggle } from '../components/ui';
import { Loading } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';

const nextDay = (day) => day.openTime && day.closeTime && day.closeTime <= day.openTime;

/** When guests can order and book, for each day of the week. */
const MealSchedule = () => {
  const { data, error, load } = useLoad('/schedule', 'Opening hours could not be loaded.');
  const { busy, save } = useSave();
  const [changes, setChanges] = useState({}); // by day id
  const [problem, setProblem] = useState('');
  const week = (Array.isArray(data) ? data : []).map((day) => ({ ...day, ...changes[day._id] }));
  const dirty = Object.keys(changes).length > 0;
  const change = (id, values) => { setProblem(''); setChanges({ ...changes, [id]: { ...changes[id], ...values } }); };
  const submit = (event) => {
    event.preventDefault();
    if (!week.some((d) => d.isOpen)) { setProblem('At least one day must be open.'); return; }
    save(() => api.put('/schedule', { weeklySchedule: week }), 'Opening hours saved', () => { setChanges({}); load(); });
  };
  const time = (day, key, words) => (day.isOpen
    ? <input type="time" required aria-label={`${day.day} ${words}`} value={day[key] || ''} onChange={(e) => change(day._id, { [key]: e.target.value })} className="dx-input !w-36" />
    : <span className="text-soft">No hours</span>);

  return (
    <form onSubmit={submit} className="space-y-[22px]">
      <PageTitle title="Opening hours" actions={(
        <>
          {dirty && <button type="button" disabled={busy} onClick={() => { setChanges({}); setProblem(''); }} className="dx-btn-ghost">Discard</button>}
          <button type="submit" disabled={busy || !dirty} className="dx-btn-primary">{busy ? 'Saving…' : 'Save hours'}</button>
        </>
      )}>Customers can order and book only while you are open.</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {problem && <Notice kind="error">{problem}</Notice>}
      {!data ? !error && <Loading /> : (
        <Rows fit="s" label="Week" cols="minmax(7rem,1fr) 9rem 10rem minmax(14rem,1.2fr)" head={['Day', 'Open', 'Opens', 'Closes']}
          items={week.map((day) => ({
            key: day._id, label: day.day,
            cells: [
              <strong key="d">{day.day}</strong>,
              <span key="o" className="inline-block"><Toggle label={<><span className="sr-only">{day.day} </span>{day.isOpen ? 'Open' : 'Closed'}</>} checked={Boolean(day.isOpen)} onChange={(isOpen) => change(day._id, { isOpen })} /></span>,
              time(day, 'openTime', 'opens at'),
              <span key="c" className="inline-flex flex-wrap items-center justify-end tabled:justify-start gap-x-3 gap-y-1">{time(day, 'closeTime', 'closes at')}{day.isOpen && nextDay(day) && <span className="text-sm text-soft">next day</span>}</span>,
            ],
          }))} />
      )}
      <Notice kind="info" title="Closing after midnight is fine">2:00 AM counts as the end of the same evening.</Notice>
    </form>
  );
};

export default MealSchedule;
