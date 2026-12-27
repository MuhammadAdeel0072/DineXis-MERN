import { useState } from 'react';
import Dialog from '../Dialog';
import { Line, Panel } from '../DayFigures';
import { useLoad } from '../../hooks/useLoad';
import { money, personName } from '../../utils/moneyText';
import { amountText } from '../../utils/stockText';
import { LoadError, Loading } from './parts';
import { CountResult } from './Ingredients';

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
  const [shown, setShown] = useState(null);
  return (
    <div className="space-y-6">
      {dates && (
        <div className="flex flex-wrap gap-3">
          <div><label htmlFor="waste-from" className="dx-label">From</label><input id="waste-from" type="date" value={dates.from} onChange={(e) => e.target.value && setDates({ ...dates, from: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
          <div><label htmlFor="waste-to" className="dx-label">To</label><input id="waste-to" type="date" value={dates.to} onChange={(e) => e.target.value && setDates({ ...dates, to: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
        </div>
      )}
      {wrong && <p role="alert" className="dx-alert-error">The end date must be on or after the start date.</p>}
      <LoadError error={error || settings.error || counts.error} load={() => { load(); settings.load(); counts.load(); }} />
      {!data ? !error && !wrong && <Loading /> : (
        <>
          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <Panel title="Thrown away">
              {Object.keys(data.byCause).length === 0 && <p className="text-sm text-muted">No waste was recorded.</p>}
              {Object.entries(data.byCause).sort((a, b) => b[1] - a[1]).map(([cause, value]) => <Line key={cause} label={cause}>{money(value)}</Line>)}
              <div className="border-t border-white/10 mt-2 pt-2"><Line strong label="Waste">{money(data.wasteValue)}</Line></div>
            </Panel>
            <Panel title="Found by counting">
              <Line strong label={data.differenceValue > 0 ? 'Extra' : 'Missing without a reason'}>{money(Math.abs(data.differenceValue))}</Line>
              <p className="mt-3 text-sm text-muted">What was counted, compared with deliveries, recipes and recorded waste. Portions that are too big, waste nobody wrote down and theft all show up here.</p>
            </Panel>
          </div>
          {data.unpriced > 0 && <p role="status" className="text-sm text-gold">{data.unpriced} {data.unpriced === 1 ? 'entry has' : 'entries have'} no known price and {data.unpriced === 1 ? 'is' : 'are'} not in these amounts.</p>}
          <section aria-label="By ingredient" className="glass rounded-3xl border border-white/10 overflow-hidden">
            <h2 className="font-bold text-soft-white p-5 sm:px-6">By ingredient, the costliest gap first</h2>
            {data.rows.length === 0 ? <p className="dx-empty">Nothing was recorded in this period.</p> : (
              <div className="dx-table-wrap"><table className="w-full text-sm">
                <thead><tr className="text-xs text-muted">{['Ingredient', 'Delivered', 'Used in dishes', 'Wasted', 'Gap when counted', 'Gap in rupees'].map((h, i) => <th key={h} scope="col" className={`px-4 sm:px-6 py-3 font-bold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                <tbody>{data.rows.map((r) => (
                  <tr key={r.name} className="border-t border-white/5 text-soft-white tabular-nums">
                    <th scope="row" className="px-4 sm:px-6 py-3 text-left font-semibold">{r.name}</th>
                    {[r.received, r.used, r.wasted].map((q, i) => <td key={i} className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{amountText(q, r.unit)}</td>)}
                    <td className={`px-4 sm:px-6 py-3 text-right whitespace-nowrap ${r.difference < 0 ? 'text-error' : ''}`}>{gap(r)}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{money(r.differenceValue)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      {counts.data?.counts.length > 0 && (
        <Panel title="Last counts"><ul className="divide-y divide-white/5">{counts.data.counts.map((c) => <li key={c._id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-soft-white min-w-0 break-words">{new Date(c.createdAt).toLocaleString()}, {personName(c.by)}, {c.lines.length} counted{c.note ? `. ${c.note}` : ''}</span><button type="button" onClick={() => setShown(c)} className="dx-btn-ghost text-xs">Show</button></li>)}</ul></Panel>
      )}
      {shown && <Dialog title={`Count of ${new Date(shown.createdAt).toLocaleDateString()}`} onClose={() => setShown(null)}><CountResult count={shown} /></Dialog>}
    </div>
  );
};

export default WasteReport;
