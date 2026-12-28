import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, CircleAlert, CircleCheck, Lightbulb, TrendingUp, TriangleAlert } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useInsight } from '../../hooks/useInsight';
import { mayOpen } from '../../utils/pageAccess';
import { CHANNELS, dishName, num, pct, plural, rs, withPeriod } from '../../utils/insightText';
import { Bars, Delta, Dot, Empty, Explain, Figure, Figures, Frame, Panel, Whole } from './parts';
import { Trend } from './charts';

const LEVELS = {
  critical: { name: 'Act now', Icon: CircleAlert, tone: 'text-error', edge: '!border-error/50' },
  warning: { name: 'Look into this', Icon: TriangleAlert, tone: 'text-warning', edge: '' },
  good: { name: 'Going well', Icon: TrendingUp, tone: 'text-success' },
  note: { name: 'Worth knowing', Icon: Lightbulb, tone: 'text-info' },
};
const rootOf = (link) => `/${link.split(/[/?]/)[1]}`;

const Ticket = ({ insight: i, params, can }) => {
  const { name, Icon, tone, edge } = LEVELS[i.level];
  return (
    <li className={`ins-ticket md:row-span-2 md:grid md:grid-rows-subgrid md:!gap-0 md:max-xl:last:odd:col-span-2 ${edge}`}>
      <div className="p-5 flex-1">
        <p className={`flex items-center gap-2 text-sm font-semibold ${tone}`}><Icon className="w-4 h-4 shrink-0" aria-hidden="true" />{name}</p>
        <h3 className="mt-3 text-lg leading-snug font-semibold text-soft-white">{i.title}</h3>
        {i.detail && <p className="mt-2 text-sm leading-relaxed text-muted">{i.detail}</p>}
        <p className="mt-3 text-sm font-semibold text-soft-white">{i.impact}</p>
      </div>
      <div className="ins-tear p-5 pt-4">
        <p className="text-sm leading-relaxed text-soft-white">{i.advice}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
          {mayOpen(can, rootOf(i.link)) && <Link to={withPeriod(i.link, params)} className="ins-link">{i.action}<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}
        </div>
        <p className="text-xs text-muted">Based on: {i.basis}</p>
      </div>
    </li>
  );
};

const Tickets = ({ list, params, can }) => {
  const [all, setAll] = useState(false);
  if (!list.length) return <p className="ins-panel flex items-center gap-3 p-5 text-soft-white"><CircleCheck className="w-5 h-5 text-success shrink-0" aria-hidden="true" />Nothing needs your attention in this period.</p>;
  return (
    <section aria-label="Needs attention">
      <div className="flex items-center justify-between gap-4 mb-3">
        <h2 className="ins-h2">Needs attention</h2>
        {list.length > 3 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="ins-link">{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
      </div>
      <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-y-0 md:[&>li]:mb-4">{(all ? list : list.slice(0, 3)).map((i) => <Ticket key={i.id} insight={i} params={params} can={can} />)}</ul>
    </section>
  );
};

const Notes = ({ list, params, can }) => (
  <Panel title="Worth knowing">
    {!list.length && <p className="text-sm text-muted">Patterns such as quiet weekdays and overlooked dishes appear here once there are a few weeks of sales.</p>}
    <ul className="divide-y divide-white/10">
      {list.map((i) => {
        const { Icon, tone, name } = LEVELS[i.level];
        return (
          <li key={i.id} className="py-4 first:pt-0 last:pb-0 flex gap-3">
            <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${tone}`} aria-label={name} />
            <div className="min-w-0"><h3 className="font-semibold text-soft-white">{i.title}</h3><p className="mt-1 text-sm leading-relaxed text-muted">{i.detail} <span className="text-soft-white">{i.impact}.</span></p><p className="mt-1 text-sm leading-relaxed text-soft-white">{i.advice}</p>
              {mayOpen(can, rootOf(i.link)) && <Link to={withPeriod(i.link, params)} className="ins-link">{i.action}<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}</div>
          </li>
        );
      })}
    </ul>
  </Panel>
);

const Overview = ({ query, params }) => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const state = useInsight(`overview?${query}`);
  const to = (link) => withPeriod(link, params);
  return (
    <Frame state={state}>{(d) => {
      if (!d.bills.now && !d.bills.before && !d.insights.length) return <Empty title="No sales in this period yet" action={mayOpen(can, '/counter') && <Link to="/counter" className="dx-btn-primary">Open the counter</Link>}>Insights begin with your first paid bill. Choose a longer period above, or take an order at the counter.</Empty>;
      const urgent = d.insights.filter((i) => ['critical', 'warning'].includes(i.level));
      const total = d.channels.reduce((sum, c) => sum + Math.max(0, c.sales.now), 0);
      return (
        <>
          <p className="font-serif text-2xl sm:text-3xl leading-snug text-soft-white max-w-3xl text-balance">{d.headline}</p>

          <div className="ins-panel overflow-hidden">
            <div className="p-4 sm:p-6">
              <div className="flex flex-wrap items-end gap-x-5 gap-y-1 mb-5">
                <div><p className="flex items-center gap-1 text-sm text-muted">Sales<Explain about="sales">Money guests paid, without tax and after refunds. The same figure as on your Profit page.</Explain></p>
                  <p className="text-4xl sm:text-5xl font-semibold tracking-tight text-soft-white">{rs(d.sales.now)}</p></div>
                <div className="min-h-[44px] flex items-center"><Delta {...d.sales} vs /></div>
                <Link to={to('/insights/sales')} className="ins-link sm:ml-auto">Explore sales<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>
              </div>
              <Trend chart={d.chart} onPick={(day) => navigate(`/insights/sales?period=custom&from=${day}&to=${day}`)} />
            </div>
            <Figures className="border-t border-white/10">
              <Figure label="Paid bills" value={num(d.bills.now)} to={to('/insights/sales')}><Delta {...d.bills} /></Figure>
              <Figure label="Average bill" about="Sales divided by the number of paid bills." value={rs(d.averageBill.now)} to={to('/insights/sales')}><Delta {...d.averageBill} /></Figure>
              {d.leftOver ? (
                <Figure label="Left after expenses" about="Sales less every expense you recorded. It is your profit only when all costs are entered." value={rs(d.leftOver.now)} to={to('/insights/costs')} hint={d.missing.length ? `Without ${d.missing.join(', ').toLowerCase()}` : ''}><Delta {...d.leftOver} /></Figure>
              ) : <Figure label="Cancelled orders" value={pct(d.cancelledShare.now, 1)} to={to('/insights/service')}><Delta {...d.cancelledShare} good="down" points /></Figure>}
              {d.foodShare ? (
                <Figure label="Food cost" about="Of every Rs. 100 in dish sales, how much the ingredients cost. Only dishes with a recipe or a cost of your own count." value={d.foodShare.now === null ? 'Not known' : pct(d.foodShare.now)} to={to('/insights/menu')}>{d.foodShare.now === null ? <span className="text-sm text-muted">Add recipes to see this</span> : <Delta {...d.foodShare} good="down" points />}</Figure>
              ) : <Figure label="Guest rating" value={d.rating.now === null ? 'None yet' : d.rating.now.toFixed(1)} to={to('/insights/guests')}><span className="text-sm text-muted">{plural(d.rating.count, 'rating')}</span></Figure>}
            </Figures>
          </div>

          <Tickets list={urgent} params={params} can={can} />

          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-6 min-w-0">
            <Panel title="Best sellers" actions={<Link to={to('/insights/menu')} className="ins-link -my-2">All dishes<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>
              <Bars empty="No dishes were sold in this period." rows={d.bestSellers.map((x) => ({ key: `${x.product}${x.variantName || ''}`, label: dishName(x), value: x.sales, text: rs(x.sales), to: to(`/insights/menu?${new URLSearchParams({ dish: x.product, size: x.variantName || '' })}`), note: <><span>{num(x.qty)} sold</span><Delta now={x.sales} before={x.salesBefore} /></> }))} />
            </Panel>
              <Panel title="How guests ordered">
                <Whole label="Share of sales" parts={d.channels.map((c) => ({ name: CHANNELS[c.key].name, value: c.sales.now, color: CHANNELS[c.key].color }))} />
                {!d.channels.length && <p className="text-sm text-muted">Nothing was sold.</p>}
                <ul className="divide-y divide-white/5">{d.channels.map((c) => (
                  <li key={c.key} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_3rem_7rem_7rem] items-center gap-x-4 py-2.5 text-sm text-soft-white tabular-nums">
                    <span className="flex items-center gap-2 font-medium"><Dot color={CHANNELS[c.key].color} />{CHANNELS[c.key].name}</span>
                    <span className="hidden sm:block text-right text-muted">{total ? pct(Math.max(0, c.sales.now) / total) : '–'}</span>
                    <span className="text-right font-semibold">{rs(c.sales.now)}</span>
                    <span className="col-span-2 sm:col-span-1 sm:text-right">{c.sales.before > 0 ? <Delta {...c.sales} /> : <span className="text-muted">{d.period.previous ? 'New' : '–'}</span>}</span>
                  </li>
                ))}</ul>
              </Panel>
            </div>
              <Notes list={d.insights.filter((i) => !urgent.includes(i))} params={params} can={can} />
          </div>
        </>
      );
    }}</Frame>
  );
};

export default Overview;
