import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import api, { socket } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import DayFigures, { Panel } from '../components/DayFigures';
import { errorText } from '../utils/orderText';
import { dayName, money } from '../utils/moneyText';

/** Sales of the last seven days. The amounts are written out, so the bars only help the eye. */
const Trend = ({ days, onDay }) => {
  const most = Math.max(...days.map((d) => d.net), 0);
  return (
    <Panel title="Sales of the last 7 days">
      <ul className="space-y-1">
        {days.map((d) => (
          <li key={d.day}>
            <button type="button" onClick={() => onDay(d.day)} title={`${dayName(d.day)}: ${money(d.net)}`} className="w-full grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 rounded-lg px-2 min-h-[36px] text-sm text-left hover:bg-white/5">
              <span className="text-muted">{dayName(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span aria-hidden="true" className="block"><span className="block h-3 bg-gold rounded-r" style={{ width: most > 0 && d.net > 0 ? `max(2px, ${(d.net / most) * 100}%)` : 0 }} /></span>
              <span className="text-soft-white font-semibold tabular-nums text-right">{money(d.net)}<span className="block text-xs font-normal text-muted">{d.closed ? 'Closed' : 'Not closed'}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};

/** The money of one day: today, or any day before it. */
const Finance = () => {
  const { can } = useAuth();
  const [day, setDay] = useState('today');
  const [data, setData] = useState(null);
  const [trend, setTrend] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    return Promise.all([api.get(`/finance/days/${day}`), api.get('/finance/trend')]).then(([view, days]) => {
      if (request !== latest.current) return;
      setData(view.data);
      setTrend(days.data.days);
      setError('');
    }).catch((err) => { if (request === latest.current) setError(errorText(err, 'The figures could not be loaded.')); });
  }, [day]);
  useEffect(() => {
    load();
    let soon;
    const later = () => { clearTimeout(soon); soon = setTimeout(load, 800); };
    const timer = setInterval(load, 60000);
    socket.on('orderUpdate', later);
    return () => { clearInterval(timer); clearTimeout(soon); socket.off('orderUpdate', later); };
  }, [load]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Daily <span className="text-gold">Finance</span></h1>
          <p className="text-muted mt-2 text-sm">Money received, given back and spent on one business day.</p>
        </div>
        {data && (
          <div>
            <label htmlFor="finance-day" className="dx-label">Day</label>
            <input id="finance-day" type="date" max={data.today > data.openDay ? data.today : data.openDay} value={data.day} onChange={(e) => e.target.value && setDay(e.target.value)} className="dx-input !w-auto [color-scheme:dark]" />
          </div>
        )}
      </header>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!data ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 glass rounded-2xl border border-white/10 px-5 py-4">
            <p className="text-soft-white"><strong>{dayName(data.day)}</strong> <span className={`dx-badge ml-2 ${data.closing ? 'dx-badge-success' : 'dx-badge-info'}`}>{data.closing ? 'Closed' : 'Open'}</span></p>
            {data.checks.length > 0 && <p className="text-sm text-gold">{data.checks.length} {data.checks.length === 1 ? 'thing needs' : 'things need'} attention before closing.</p>}
            {can('day.close') && !data.onePart && <Link to={`/closing?day=${data.day}`} className="dx-btn-ghost">{data.closing ? 'Closing report' : 'Close the day'}</Link>}
          </div>
          <DayFigures figures={data.figures} />
          {trend && <Trend days={trend} onDay={setDay} />}
        </>
      )}
    </div>
  );
};

export default Finance;
