import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useInsight } from '../../hooks/useInsight';
import { pct, plural, rs } from '../../utils/insightText';
import { Bars, Delta, Dot, Empty, Figure, Figures, Frame, Panel, Table } from './parts';

// Costs are shades of grey; what is left is the figure that matters.
const SHADES = [88, 72, 58, 46, 36, 28, 22];
const shade = (i) => `color-mix(in oklab, var(--viz-before) ${SHADES[Math.min(i, SHADES.length - 1)]}%, var(--color-surface))`;

const Costs = ({ query }) => {
  const state = useInsight(`costs?${query}`);
  return (
    <Frame state={state}>{(d) => {
      const spent = d.byCategory.filter((c) => c.now > 0);
      const whole = Math.max(d.sales.now, d.expenses.now);
      const { stock } = d;
      const dearer = stock?.prices.filter((p) => Math.abs(p.rise) >= 0.01) || [];
      if (!d.sales.now && !d.expenses.now && !d.byCategory.length && !stock?.waste) return <Empty title="Nothing was sold or spent" action={<Link to="/expenses" className="dx-btn-primary">Record an expense</Link>}>Choose a longer period, or record what you spend to see where the money goes.</Empty>;
      return (
        <>
          <div className="ins-panel overflow-hidden"><Figures>
            <Figure label="Sales" value={rs(d.sales.now)}><Delta {...d.sales} /></Figure>
            <Figure label="Expenses" about="Everything you recorded under Expenses, on the day it was paid." value={rs(d.expenses.now)} to="/expenses"><Delta {...d.expenses} good="down" /></Figure>
            <Figure label="Left after expenses" about="Sales less recorded expenses. It is your profit only when every cost is entered." value={rs(d.leftOver.now)} to="/profit">{d.knewBefore ? <Delta {...d.leftOver} /> : <span className="text-sm text-muted">No expenses recorded before</span>}</Figure>
            <Figure label="Still owed to suppliers" about="Deliveries you have not paid for yet, as of now. They count as an expense when you pay." value={rs(d.owedToSuppliers)} to="/stock?tab=suppliers"><span className="text-sm text-muted">Right now</span></Figure>
          </Figures></div>

          <Panel title="Where the money went" note={d.sales.now > 0 ? (d.leftOver.now >= 0 ? `Of every Rs. 100 you sold, Rs. ${Math.round((d.leftOver.now / d.sales.now) * 100)} was left after expenses.` : `You spent Rs. ${Math.round((d.expenses.now / d.sales.now) * 100)} for every Rs. 100 you sold.`) : undefined}
            actions={<Link to="/expenses" className="ins-link -my-2">All expenses<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>
            {whole > 0 && <div className="flex gap-0.5 h-7 mb-5" role="img" aria-label="Sales divided into expenses and what is left. The list below has every amount.">
              {spent.map((c, i) => <span key={c.category} title={`${c.category}: ${rs(c.now)}`} className="block h-7 rounded" style={{ flex: `${c.now} 1 0`, minWidth: 3, background: shade(i) }} />)}
              {d.leftOver.now > 0 && <span title={`Left: ${rs(d.leftOver.now)}`} className="block h-7 rounded" style={{ flex: `${d.leftOver.now} 1 0`, minWidth: 3, background: 'var(--viz-now)' }} />}
            </div>}
            <ul className="divide-y divide-white/5">
              {[...spent.map((c, i) => ({ ...c, name: c.category, color: shade(i) })), ...(d.leftOver.now > 0 ? [{ name: 'Left after expenses', now: d.leftOver.now, before: d.knewBefore ? d.leftOver.before : null, color: 'var(--viz-now)', left: true }] : [])].map((c) => (
                <li key={c.name} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_8rem_8rem_9rem] items-center gap-x-4 gap-y-1 py-3 text-sm text-soft-white tabular-nums">
                  <span className="flex items-center gap-2.5 font-medium"><Dot color={c.color} />{c.name}</span>
                  <span className="text-right font-semibold">{rs(c.now)}</span>
                  <span className="sm:text-right text-muted">{d.sales.now > 0 ? `${pct(c.now / d.sales.now, 1)} of sales` : ''}</span>
                  <span className="text-right">{c.before > 0 ? <Delta now={c.now} before={c.before} good={c.left ? 'up' : 'down'} /> : <span className="text-muted">{d.period.previous ? 'None before' : '–'}</span>}</span>
                </li>
              ))}
            </ul>
            {!spent.length && <p className="text-sm text-muted">No expenses were recorded in this period.</p>}
            {d.missing.length > 0 && <p className="mt-4 rounded-lg bg-white/5 px-4 py-3 text-sm text-soft-white">Not recorded in this period: {d.missing.join(', ').toLowerCase()}. What is left looks better than it is until you <Link to="/expenses" className="text-gold underline underline-offset-4">enter them</Link>.</p>}
          </Panel>

          {!stock ? <p className="ins-panel p-5 text-sm text-muted">Stock is shared by all branches, so waste and buying prices are shown when you look at all branches.</p> : (
            <div className="grid lg:grid-cols-2 gap-6">
              <Panel title="Food thrown away" note={stock.waste > 0 && d.sales.now > 0 ? `${pct(stock.waste / d.sales.now, 1)} of sales.` : undefined} actions={<Link to="/stock?tab=waste" className="ins-link -my-2">By ingredient<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>
                <p className="flex flex-wrap items-baseline gap-x-3 mb-3"><span className="text-3xl font-semibold text-soft-white">{rs(stock.waste)}</span><Delta now={stock.waste} before={stock.wasteBefore} good="down" /></p>
                <Bars empty="No waste was recorded in this period." rows={Object.entries(stock.byCause).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([cause, value]) => ({ key: cause, label: cause, value, text: rs(value) }))} />
                {stock.gap !== 0 && <p className="mt-4 pt-4 border-t border-white/10 text-sm text-soft-white">Counting found {rs(Math.abs(stock.gap))} {stock.gap < 0 ? 'missing that nobody can explain' : 'more than expected'}.</p>}
                {stock.unpriced > 0 && <p className="mt-2 text-sm text-muted">{plural(stock.unpriced, 'entry', 'entries')} without a price {stock.unpriced === 1 ? 'is' : 'are'} not in these amounts.</p>}
              </Panel>
              <Panel title="What suppliers charge" about="The last price you paid in this period, against the last price before it." actions={<Link to="/stock?tab=buying" className="ins-link -my-2">Deliveries<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>
                {!dearer.length ? <p className="text-sm text-muted">No price changed on the deliveries of this period.</p> : (
                  <Table label="Changed prices" heads={['Ingredient', 'Before', 'Now', 'Change']} rows={dearer.slice(0, 8).map((p) => ({ key: p.id, cells: [<span key="n">{p.name}<span className="block font-normal text-muted">a {p.unitName}</span></span>, rs(p.before * p.per), rs(p.now * p.per), <Delta key="d" now={p.now} before={p.before} good="down" />] }))} />
                )}
              </Panel>
            </div>
          )}
        </>
      );
    }}</Frame>
  );
};

export default Costs;
