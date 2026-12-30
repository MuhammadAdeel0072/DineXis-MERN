import { useEffect, useRef } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';
import { DEFAULT_PERIOD, PERIODS, withPeriod } from '../utils/insightText';
import { addDays, localToday } from '../utils/dayText';
import PageTitle from '../components/PageTitle';
import { Chips } from '../components/ui';
import Overview from '../components/insights/Overview';
import Sales from '../components/insights/Sales';
import MenuInsights from '../components/insights/MenuInsights';
import Costs from '../components/insights/Costs';
import Service from '../components/insights/Service';
import Guests from '../components/insights/Guests';
import BranchInsights from '../components/insights/BranchInsights';
import Assistant from '../components/insights/Assistant';

const SECTIONS = [
  ['', 'Overview', Overview], ['sales', 'Sales', Sales], ['menu', 'Menu', MenuInsights], ['costs', 'Costs', Costs, 'owner'],
  ['service', 'Service', Service], ['guests', 'Guests', Guests], ['branches', 'Branches', BranchInsights, 'owner'],
];

// What the assistant can explain.
const TOPICS = { '': 'overview', sales: 'sales', menu: 'menu', costs: 'costs', service: 'service' };

const PeriodPicker = ({ params, setParams }) => {
  const chosen = params.get('period') || DEFAULT_PERIOD;
  const today = localToday();
  const [from, to] = [params.get('from') || addDays(today, -6), params.get('to') || today];
  const change = (period, dates = {}) => {
    const next = new URLSearchParams(params);
    for (const key of ['from', 'to', 'page']) next.delete(key);
    next.set('period', period);
    if (period === 'custom') { next.set('from', dates.from || from); next.set('to', dates.to || to); }
    setParams(next);
  };
  const pickDay = (key) => (e) => {
    const day = e.target.value;
    if (!day) return;
    // Moving one end past the other takes the other along.
    if (key === 'from') change('custom', { from: day, to: to < day ? day : to });
    else change('custom', { from: from > day ? day : from, to: day });
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label="Period" value={chosen} onChange={(e) => change(e.target.value)} className="dx-input !w-auto md:hidden">
        {PERIODS.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <Chips label="Period" options={PERIODS} value={chosen} onChange={(key) => change(key)} className="max-md:hidden" />
      {chosen === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-soft">
          <input type="date" aria-label="From" value={from} onChange={pickDay('from')} className="dx-input !w-auto" />
          to
          <input type="date" aria-label="To" value={to} onChange={pickDay('to')} className="dx-input !w-auto" />
        </div>
      )}
    </div>
  );
};

/** How the restaurant is doing, and what to do about it. */
const Insights = () => {
  const { section = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const { several } = useBranches();
  const tabs = useRef(null);
  const open = SECTIONS.filter(([, , , need]) => !need || can(need));
  const current = open.find(([key]) => key === section);
  // On a phone the open tab may be outside the row.
  useEffect(() => {
    const row = tabs.current; const tab = row?.querySelector('[aria-current]');
    if (tab) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 16;
    document.getElementById('main')?.scrollTo?.(0, 0);
  }, [section]);
  if (!current) return <Navigate to="/insights" replace />;
  const [, name, Section] = current;
  const query = new URLSearchParams([['period', params.get('period') || DEFAULT_PERIOD], ...['from', 'to'].filter((k) => params.get(k)).map((k) => [k, params.get(k)])]).toString();
  return (
    <div className="space-y-[22px]">
      <PageTitle title={<>Insights{section && <span className="sr-only">: {name}</span>}</>}>How the restaurant is doing, and what to do about it</PageTitle>
      <nav ref={tabs} aria-label="Insights pages" className="flex gap-2 max-md:-mx-5 max-md:px-5 max-md:py-1 overflow-x-auto no-scrollbar">
        {open.filter(([key]) => key !== 'branches' || several || key === section).map(([key, label]) => (
          <Link key={key} to={withPeriod(`/insights${key && `/${key}`}`, params)} aria-current={key === section ? 'page' : undefined} className="dx-chip shrink-0">{label}</Link>
        ))}
      </nav>
      <PeriodPicker params={params} setParams={setParams} />
      {TOPICS[section] && <Assistant key={section} topic={TOPICS[section]} query={query} />}
      <Section query={query} params={params} setParams={setParams} />
    </div>
  );
};

export default Insights;
