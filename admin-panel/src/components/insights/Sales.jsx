import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useInsight } from '../../hooks/useInsight';
import { useLoad } from '../../hooks/useLoad';
import Dialog from '../Dialog';
import OrderDetails from '../OrderDetails';
import { CHANNELS, METHODS, num, pct, plural, pointName, rs } from '../../utils/insightText';
import { Bars, ChartPanel, Delta, Dot, Figure, Figures, Frame, Panel, Table } from './parts';
import { BusyMap, Trend } from './charts';

const OneOrder = ({ bill, onClose }) => {
  const { data, error, load } = useLoad(`/orders/${bill.id}`, 'This order could not be loaded.');
  return (
    <Dialog wide title={`Order ${bill.number}`} onClose={onClose}>
      {error ? <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost">Try again</button></div>
        : data ? <OrderDetails order={data} /> : <div role="status" className="dx-skeleton h-56"><span className="sr-only">Loading…</span></div>}
    </Dialog>
  );
};

/** The bills behind the figures. */
const Bills = ({ query, channel, setChannel, channels }) => {
  const { can } = useAuth();
  const [view, setView] = useState({ sort: 'newest', page: 1, query, channel });
  const [open, setOpen] = useState(null);
  // Another period or kind of order starts at the first page again.
  const page = view.query === query && view.channel === channel ? view.page : 1;
  const { data, error, busy, load } = useInsight(`bills?${query}&channel=${channel}&sort=${view.sort}&page=${page}`);
  const go = (changes) => setView({ ...view, page: 1, query, channel, ...changes });
  return (
    <Panel id="bills" title="The bills" note="Every bill behind these figures.">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div role="group" aria-label="Kind of order" className="flex flex-wrap gap-2">
          {[['', 'All'], ...channels.map((c) => [c.key, CHANNELS[c.key].name])].map(([key, name]) => <button key={key} type="button" aria-pressed={key === channel} onClick={() => setChannel(key)} className="ins-chip">{name}</button>)}
        </div>
        <select aria-label="Order of the bills" value={view.sort} onChange={(e) => go({ sort: e.target.value })} className="dx-input !w-auto"><option value="newest">Newest first</option><option value="largest">Largest first</option></select>
      </div>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost">Try again</button></div>}
      {!data ? !error && <div className="dx-skeleton h-72" /> : data.total === 0 ? <p className="text-sm text-muted py-8 text-center">No bills in this period.</p> : (
        <div className={`transition-opacity ${busy ? 'opacity-50' : ''}`}>
          <ul className="divide-y divide-white/5">
            {data.bills.map((b) => {
              const row = (
                <>
                  <span className="min-w-0 text-left"><span className="block font-semibold text-soft-white break-words">{b.number}{b.name && <span className="font-normal text-muted"> {b.name}</span>}</span>
                    <span className="flex items-center gap-2 text-muted"><Dot color={CHANNELS[b.channel].color} />{CHANNELS[b.channel].name}, {new Date(b.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
                  <span className="text-right tabular-nums whitespace-nowrap"><span className="block font-semibold text-soft-white">{rs(b.sales)}</span>{b.refunded > 0 && <span className="text-warning">{rs(b.refunded)} refunded</span>}</span>
                </>
              );
              const look = 'w-full flex items-center justify-between gap-4 py-3 px-2 -mx-2 text-sm rounded-lg box-content';
              return <li key={b.id}>{can('orders.view') ? <button type="button" onClick={() => setOpen(b)} className={`${look} hover:bg-white/5`}>{row}</button> : <div className={look}>{row}</div>}</li>;
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10 text-sm text-muted">
            <span>{plural(data.total, 'bill')}, page {data.page} of {data.pages}</span>
            <span className="flex gap-2"><button type="button" disabled={data.page <= 1} onClick={() => go({ page: data.page - 1 })} className="dx-btn-ghost">Previous</button><button type="button" disabled={data.page >= data.pages} onClick={() => go({ page: data.page + 1 })} className="dx-btn-ghost">Next</button></span>
          </div>
        </div>
      )}
      {open && <OneOrder bill={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
};

const Sales = ({ query, params, setParams }) => {
  const state = useInsight(`sales?${query}`);
  const [channel, setChannel] = useState('');
  const openDay = (day) => setParams(new URLSearchParams({ period: 'custom', from: day, to: day }));
  return (
    <Frame state={state}>{(d) => {
      const { unit, points } = d.chart;
      const one = d.period.length === 1;
      const best = [...d.weekdays].sort((a, b) => b.average - a.average);
      return (
        <>
          {one && params.get('period') === 'custom' && <button type="button" onClick={() => window.history.back()} className="ins-link !min-h-0"><ChevronLeft className="w-4 h-4" aria-hidden="true" />Back to the whole period</button>}
          <div className="ins-panel overflow-hidden"><Figures>
            <Figure label="Sales" about="Money guests paid, without tax and after refunds." value={rs(d.sales.now)}><Delta {...d.sales} /></Figure>
            <Figure label="Paid bills" value={num(d.bills.now)}><Delta {...d.bills} /></Figure>
            <Figure label="Average bill" about="Sales divided by the number of paid bills." value={rs(d.averageBill.now)}><Delta {...d.averageBill} /></Figure>
            <Figure label="Refunds" value={rs(d.sum.refunds)}><span className="text-sm text-muted">{d.sum.refunds > 0 ? `${pct(d.sum.refunds / d.sum.received, 1)} of money received` : 'Nothing was given back'}</span></Figure>
          </Figures></div>

          <ChartPanel title={{ hour: 'Sales by hour', day: 'Sales by day', week: 'Sales by week' }[unit]} note={unit === 'day' ? 'Choose a day to see its hours and bills.' : undefined}
            table={<Table wide label="Sales over time" heads={[unit === 'hour' ? 'Hour' : unit === 'day' ? 'Day' : 'Week', 'Sales', 'Bills', 'Before', 'Change']} rows={points.filter((p) => p.sales !== null).map((p) => ({ key: p.key, cells: [unit === 'day' ? <button type="button" onClick={() => openDay(p.key)} className="text-gold hover:underline !min-h-0">{pointName(unit, p)}</button> : pointName(unit, p), rs(p.sales), num(p.bills), rs(p.before), p.before > 0 ? <Delta now={p.sales} before={p.before} /> : '–'] }))} />}>
            <Trend chart={d.chart} onPick={openDay} height={300} />
          </ChartPanel>

          {!one && (
            <div className="grid xl:grid-cols-[3fr_2fr] gap-6">
              <ChartPanel title="When you are busy" about="What each hour of each weekday usually sells, averaged over the whole days in this period. Use it to plan shifts and offers."
                table={<Table wide label="Usual sales by weekday and hour" heads={['Hour', ...d.busy.rows.map((r) => r.name.slice(0, 3))]} rows={d.busy.hours.map((h, i) => ({ key: h, cells: [`${String(h).padStart(2, '0')}:00`, ...d.busy.rows.map((r) => rs(r.cells[i].sales))] }))} />}>
                <BusyMap busy={d.busy} />
              </ChartPanel>
              <Panel title="A usual weekday" note={best.length > 1 && best[0].average > 0 ? `${best[0].name} sells the most.` : undefined}>
                <Bars empty="There are no whole days in this period yet." rows={d.weekdays.map((w) => ({ key: w.weekday, label: w.name, value: w.average, text: rs(w.average) }))} />
              </Panel>
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6">
            <Panel title="How guests ordered">
              <Bars rows={d.channels.map((c) => ({ key: c.key, label: CHANNELS[c.key].name, value: c.sales.now, text: rs(c.sales.now), color: CHANNELS[c.key].color, note: <><span>{plural(c.bills.now, 'bill')}{c.bills.now ? `, ${rs(c.sales.now / c.bills.now)} on average` : ''}</span><Delta {...c.sales} /></> }))} />
            </Panel>
            <Panel title="How guests paid" note="Sales without tax and after refunds.">
              <Bars rows={d.methods.map((m) => ({ key: m.method, label: METHODS[m.method] || m.method, value: m.sales, text: rs(m.sales), note: <span>{plural(m.bills, 'payment')}</span> }))} />
              <dl className="mt-4 pt-4 border-t border-white/10 text-sm space-y-2">
                {[['Money received', d.sum.received], ['Tax for the tax office', -d.sum.tax], ['Refunds', -d.sum.refunds + 0], ['Sales', d.sum.net]].map(([k, v], i) => <div key={k} className={`flex justify-between gap-4 ${i === 3 ? 'font-semibold text-soft-white' : 'text-muted'}`}><dt>{k}</dt><dd className="tabular-nums text-soft-white">{rs(v)}</dd></div>)}
              </dl>
            </Panel>
          </div>
          <Bills query={query} channel={channel} setChannel={setChannel} channels={d.channels} />
        </>
      );
    }}</Frame>
  );
};

export default Sales;
