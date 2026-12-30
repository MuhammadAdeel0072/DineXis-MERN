import { useState } from 'react';
import api from '../../services/api';
import Dialog from '../Dialog';
import { Bars, Card, Kpi, Notice, Pairs } from '../ui';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { money, personName } from '../../utils/moneyText';
import { amountText } from '../../utils/stockText';
import { LoadError, Loading, StockHead } from './parts';
import { CountResult, Waste } from './Ingredients';

const gap = (r) => (r.difference === 0 ? 'None' : `${amountText(Math.abs(r.difference), r.unit)} ${r.difference < 0 ? 'missing' : 'extra'}`);

/** What recipes used, what was thrown away, and what nobody can explain. */
const WasteReport = () => {
  const settings = useLoad('/settings');
  const [chosen, setDates] = useState(null);
  const today = settings.data?.businessDate;
  const dates = chosen || (today && { from: `${today.slice(0, 8)}01`, to: today }); // this month so far
  const wrong = dates && dates.to < dates.from;
  const { data, error, load } = useLoad(dates && !wrong ? `/stock/report?startDate=${dates.from}&endDate=${dates.to}` : null, 'The report could not be loaded.');
  const counts = useLoad('/stock/counts?limit=10');
  const stock = useLoad('/stock/ingredients');
  const { busy, save } = useSave();
  const [shown, setShown] = useState(null);
  const [recording, setRecording] = useState(false);
  const causes = data ? Object.entries(data.byCause).sort((a, b) => b[1] - a[1]) : [];
  const gaps = data ? data.rows.filter((r) => r.difference < 0).slice(0, 5) : [];
  const last = counts.data?.counts[0];
  return (
    <>
      <StockHead tab="waste" title="Waste and gaps" note="What recipes used, what was thrown away, and what nobody can explain"
        actions={<button type="button" disabled={!stock.data?.ingredients.some((i) => i.inUse)} onClick={() => setRecording(true)} className="dx-btn-primary">Record waste</button>} />
      {dates && (
        <div className="flex flex-wrap gap-3">
          <div><label htmlFor="waste-from" className="dx-label">From</label><input id="waste-from" type="date" value={dates.from} onChange={(e) => e.target.value && setDates({ ...dates, from: e.target.value })} className="dx-input !w-auto" /></div>
          <div><label htmlFor="waste-to" className="dx-label">To</label><input id="waste-to" type="date" value={dates.to} onChange={(e) => e.target.value && setDates({ ...dates, to: e.target.value })} className="dx-input !w-auto" /></div>
        </div>
      )}
      {wrong && <Notice kind="error">The end date must be on or after the start date.</Notice>}
      <LoadError error={error || settings.error || counts.error} load={() => { load(); settings.load(); counts.load(); }} />
      {!data ? !error && !wrong && <Loading /> : (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <section aria-label="Thrown away" className="contents"><Kpi label="Thrown away" value={money(data.wasteValue)} note={causes.length ? `mostly ${causes[0][0].toLowerCase()}` : 'No waste was recorded'} /></section>
            <section aria-label="Found by counting" className="contents"><Kpi label={data.differenceValue > 0 ? 'Extra at counts' : 'Missing at counts'} value={money(Math.abs(data.differenceValue))} note={gaps.length ? `mostly ${gaps[0].name}` : 'No gaps found'} /></section>
            <Kpi label="Counts, all time" value={counts.data?.total ?? counts.data?.counts.length ?? '–'} note={last ? `last one ${new Date(last.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : 'Nothing was counted yet'} />
          </div>
          <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
            <Card title="Why food was thrown away">
              {causes.length === 0 ? <p className="text-soft">No waste was recorded in this period.</p> : <Bars height={150} bars={causes.map(([cause, value], i) => ({ key: cause, name: cause, value, text: money(value), current: i === 0 }))} />}
            </Card>
            <Card title="Largest gaps">
              {gaps.length === 0 ? <p className="text-soft">Nothing was missing when you counted.</p> : <Pairs rows={gaps.map((r) => [r.name, amountText(Math.abs(r.difference), r.unit)])} />}
              <p className="mt-4 text-sm text-soft">What was counted, compared with deliveries, recipes and recorded waste. Portions that are too big, waste nobody wrote down and theft all show up here.</p>
            </Card>
          </div>
          {data.unpriced > 0 && <p className="text-sm text-soft">{data.unpriced} {data.unpriced === 1 ? 'entry has' : 'entries have'} no known price and {data.unpriced === 1 ? 'is' : 'are'} not in these amounts.</p>}
          <section aria-label="By ingredient" className="dx-card overflow-hidden">
            <h2 className="dx-h3 px-5 py-4">By ingredient, the costliest gap first</h2>
            {data.rows.length === 0 ? <p className="dx-empty">Nothing was recorded in this period.</p> : (
              <div className="dx-table-wrap"><table className="w-full text-[15px]">
                <thead><tr className="bg-tint text-[13px] text-soft">{['Ingredient', 'Delivered', 'Used in dishes', 'Wasted', 'Gap when counted', 'Gap in rupees'].map((h, i) => <th key={h} scope="col" className={`px-5 py-3 font-medium ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                <tbody>{data.rows.map((r) => (
                  <tr key={r.name} className="border-t border-line text-ink tabular-nums">
                    <th scope="row" className="px-5 py-3 text-left font-semibold">{r.name}</th>
                    {[r.received, r.used, r.wasted].map((q, i) => <td key={i} className="px-5 py-3 text-right whitespace-nowrap">{amountText(q, r.unit)}</td>)}
                    <td className={`px-5 py-3 text-right whitespace-nowrap ${r.difference < 0 ? 'text-danger' : ''}`}>{gap(r)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">{money(r.differenceValue)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      {counts.data?.counts.length > 0 && (
        <Card title="Last counts"><ul className="divide-y divide-line">{counts.data.counts.map((c) => <li key={c._id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-ink min-w-0 break-words">{new Date(c.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}, {personName(c.by)}, {c.lines.length} counted{c.note ? `. ${c.note}` : ''}</span><button type="button" onClick={() => setShown(c)} className="dx-btn-ghost dx-small">Show</button></li>)}</ul></Card>
      )}
      {shown && <Dialog title={`Count of ${new Date(shown.createdAt).toLocaleDateString()}`} onClose={() => setShown(null)}><CountResult count={shown} /></Dialog>}
      {recording && <Dialog title="Record waste" onClose={() => setRecording(false)}><Waste ingredients={stock.data.ingredients} busy={busy} onSave={(body) => save(() => api.post('/stock/waste', body), 'Waste recorded', () => { setRecording(false); load(); stock.load(); })} /></Dialog>}
    </>
  );
};

export default WasteReport;
