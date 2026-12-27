import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from '../components/Dialog';
import { Line, Panel } from '../components/DayFigures';
import { errorText } from '../utils/orderText';
import { money } from '../utils/moneyText';

const dishName = (d) => (d.variantName ? `${d.name} (${d.variantName})` : d.name);

/** What is left of the sales. Only figures someone entered are used. */
const Profit = () => {
  const [dates, setDates] = useState(null);
  const [report, setReport] = useState(null);
  const [costs, setCosts] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      let range = dates;
      if (!range) { // this month so far
        const { businessDate } = (await api.get('/settings')).data;
        range = { startDate: `${businessDate.slice(0, 8)}01`, endDate: businessDate };
        setDates(range);
        return;
      }
      if (range.endDate < range.startDate) { setError('The end date must be on or after the start date.'); return; }
      const [profit, dishes] = await Promise.all([api.get('/finance/profit', { params: range }), api.get('/finance/dish-costs')]);
      setReport(profit.data);
      setCosts(dishes.data.dishes);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Profit could not be loaded.'));
    }
  }, [dates]);
  useEffect(() => { load(); }, [load]);

  const save = async (value) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.put(`/finance/dish-costs/${editing.product}`, { cost: value, variantName: editing.variantName });
      toast.success('Saved');
      setEditing(null);
      load();
    } catch (err) {
      toast.error(errorText(err, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  const { statement, dishes } = report || {};
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Profit</h1>
          <p className="text-muted mt-2 text-sm">Uses only recorded sales, recorded expenses and what dishes cost: your own figure, or else the recipe at real purchase prices. Nothing is estimated.</p>
        </div>
        {dates && (
          <div className="flex flex-wrap gap-3">
            <div><label htmlFor="profit-from" className="dx-label">From</label><input id="profit-from" type="date" value={dates.startDate} onChange={(e) => e.target.value && setDates({ ...dates, startDate: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
            <div><label htmlFor="profit-to" className="dx-label">To</label><input id="profit-to" type="date" value={dates.endDate} onChange={(e) => e.target.value && setDates({ ...dates, endDate: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
          </div>
        )}
      </header>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!report ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <>
          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <Panel title="Sales less expenses">
              <Line label="Money received">{money(statement.received)}</Line>
              <Line label="Refunds">{money(-statement.refunds)}</Line>
              <Line label="Tax">{money(-statement.tax)}</Line>
              <Line strong label="Sales">{money(statement.sales)}</Line>
              {Object.entries(statement.byCategory).map(([category, amount]) => <Line key={category} label={category}>{money(-amount)}</Line>)}
              <div className="border-t border-white/10 mt-2 pt-2"><Line strong label="Left over">{money(statement.result)}</Line></div>
              {statement.missing.length > 0 && <p role="status" className="mt-3 text-sm text-gold">Not recorded in this period: {statement.missing.join(', ').toLowerCase()}. Until these are entered under Expenses, this is not your full profit.</p>}
              {statement.owedToSuppliers > 0 && <p role="status" className="mt-3 text-sm text-gold">You still owe suppliers {money(statement.owedToSuppliers)}. It is not taken off here until you pay it.</p>}
              {statement.mealPlansLeftOut && <p className="mt-3 text-sm text-muted">Money for meal plans is not included.</p>}
            </Panel>
            <Panel title="Margin on dishes">
              <Line label="Sales of dishes with a known cost">{money(dishes.costedSales)}</Line>
              <Line label="What those dishes cost">{money(-dishes.cost)}</Line>
              <div className="border-t border-white/10 mt-2 pt-2"><Line strong label="Margin">{money(dishes.margin)}</Line></div>
              {dishes.uncostedSales !== 0 && <p role="status" className="mt-3 text-sm text-gold">{money(dishes.uncostedSales)} was sold without a known cost and is not in this margin.</p>}
              <p className="mt-3 text-sm text-muted">This compares dishes. It is not taken off “Left over” again, because ingredients are already counted there as expenses.</p>
            </Panel>
          </div>

          <section aria-label="Dishes sold" className="glass rounded-3xl border border-white/10 overflow-hidden">
            <h2 className="font-bold text-soft-white p-5 sm:px-6">Dishes sold</h2>
            {dishes.rows.length === 0 ? <p className="dx-empty">Nothing was sold in this period.</p> : (
              <div className="dx-table-wrap"><table className="w-full text-sm">
                <thead><tr className="text-xs text-muted">{['Dish', 'Sold', 'Sales', 'Cost', 'Margin'].map((h, i) => <th key={h} scope="col" className={`px-4 sm:px-6 py-3 font-bold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                <tbody>{dishes.rows.map((d) => (
                  <tr key={dishName(d)} className="border-t border-white/5 text-soft-white tabular-nums">
                    <th scope="row" className="px-4 sm:px-6 py-3 text-left font-semibold">{dishName(d)}</th>
                    <td className="px-4 sm:px-6 py-3 text-right">{d.qty}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{money(d.sales)}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{d.cost === null ? <span className="text-muted">Not known</span> : money(d.cost)}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{d.margin === null ? <span className="text-muted">Not known</span> : money(d.margin)}{d.margin !== null && d.costedSales !== d.sales && <span className="block text-xs text-muted">on {money(d.costedSales)} of sales</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>

          <section aria-label="What dishes cost" className="glass rounded-3xl border border-white/10 overflow-hidden">
            <div className="p-5 sm:px-6"><h2 className="font-bold text-soft-white">What dishes cost</h2><p className="text-sm text-muted mt-1">The ingredients of one portion. Without a figure of yours, the recipe under Stock is used. A new cost applies to sales from now on. Only you see these.</p></div>
            {costs.length === 0 && <p className="dx-empty">There are no dishes on the menu.</p>}
            <ul className="divide-y divide-white/5 border-t border-white/5">
              {costs.map((d) => (
                <li key={`${d.product}-${d.variantName || ''}`} className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div className="min-w-0"><p className="text-soft-white font-semibold break-words">{dishName(d)}</p><p className="text-muted">Sold for {money(d.price)}</p></div>
                  <div className="flex items-center gap-4"><span className={(d.cost ?? d.recipeCost) === null ? 'text-muted' : 'text-soft-white font-bold'}>{(d.cost ?? d.recipeCost) === null ? 'Not known' : money(d.cost ?? d.recipeCost)}{d.recipeCost !== null && <span className="block text-xs font-normal text-muted">{d.cost === null ? 'From the recipe' : `The recipe says ${money(d.recipeCost)}`}</span>}</span>
                    <button type="button" onClick={() => { setCost(d.cost ?? ''); setEditing(d); }} aria-label={`Set the cost of ${dishName(d)}`} className="dx-btn-ghost text-xs">{d.cost === null ? 'Add cost' : 'Change'}</button></div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {editing && (
        <Dialog title={`Cost of ${dishName(editing)}`} onClose={() => setEditing(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save(Number(cost)); }} className="space-y-4">
            <div><label htmlFor="dish-cost" className="dx-label">Cost of one portion (Rs.)</label><input id="dish-cost" data-autofocus type="number" min="0" step="0.01" required value={cost} onChange={(e) => setCost(e.target.value)} className="dx-input" /></div>
            <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save cost'}</button>
            {editing.cost !== null && <button type="button" disabled={busy} onClick={() => save(null)} className="dx-btn-ghost w-full">{editing.recipeCost === null ? 'I no longer know the cost' : 'Use the recipe instead'}</button>}
          </form>
        </Dialog>
      )}
    </div>
  );
};

export default Profit;
