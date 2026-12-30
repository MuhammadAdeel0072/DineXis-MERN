import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import api, { socket } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import DayFigures, { Panel } from '../components/DayFigures';
import PageTitle from '../components/PageTitle';
import { Bars, Chips, LoadError } from '../components/ui';
import { errorText } from '../utils/orderText';
import { dayName, money } from '../utils/moneyText';

const short = (n) => (Math.abs(n) >= 1000000 ? `${(n / 1000000).toFixed(1)}m` : Math.abs(n) >= 1000 ? `${Number((n / 1000).toFixed(Math.abs(n) < 100000 ? 1 : 0))}k` : `${Math.round(n)}`);
const before = (day) => new Date(new Date(`${day}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);

/** Sales of the last seven days. Each bar opens its day. */
const Trend = ({ days, shown, onDay }) => (
  <Panel title="Sales of the last 7 days">
    <Bars bars={days.map((d) => ({ key: d.day, value: d.net, text: short(d.net), name: dayName(d.day, { weekday: 'short' }), current: d.day === shown, title: `${dayName(d.day)}: ${money(d.net)}, ${d.closed ? 'closed' : 'not closed'}`, onClick: () => onDay(d.day) }))} />
  </Panel>
);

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
    <div className="space-y-[22px]">
      <PageTitle title="Daily finance" actions={data && <>
        <Chips label="Day" options={[['today', 'Today'], ['yesterday', 'Yesterday']]} value={data.day === data.today ? 'today' : data.day === before(data.today) ? 'yesterday' : ''} onChange={(id) => setDay(id === 'today' ? 'today' : before(data.today))} />
        <input aria-label="Pick a day" type="date" max={data.today > data.openDay ? data.today : data.openDay} value={data.day} onChange={(e) => e.target.value && setDay(e.target.value)} className="dx-input !w-auto !min-h-11 !py-1.5 !rounded-full" />
      </>}>Money received, given back and spent on one business day.</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!data ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p><strong>{dayName(data.day)}</strong> <span className={`dx-badge ml-2 ${data.closing ? 'dx-badge-success' : 'dx-badge-info'}`}>{data.closing ? 'Closed' : 'Open'}</span></p>
            {data.checks.length > 0 && <p className="text-sm text-soft flex-1">{data.checks.length} {data.checks.length === 1 ? 'thing needs' : 'things need'} attention before closing.</p>}
            {can('day.close') && !data.onePart && <Link to={`/closing?day=${data.day}`} className="dx-btn-ghost">{data.closing ? 'Closing report' : 'Close the day'}</Link>}
          </div>
          <DayFigures figures={data.figures} lead={trend && <Trend days={trend} shown={data.day} onDay={setDay} />} />
        </>
      )}
    </div>
  );
};

export default Finance;
