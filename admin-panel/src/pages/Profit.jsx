import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageTitle from '../components/PageTitle';
import { Chips, Kpi, LoadError, Progress } from '../components/ui';
import Dialog from '../components/Dialog';
import { Line, Panel } from '../components/DayFigures';
import { errorText } from '../utils/orderText';
import { money } from '../utils/moneyText';

const dishName = (d) => (d.variantName ? `${d.name} (${d.variantName})` : d.name);

const same = (a, b) => a.startDate === b.startDate && a.endDate === b.endDate;
const lastMonth = ({ startDate }) => {
  const end = new Date(new Date(`${startDate}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  return { startDate: `${end.slice(0, 8)}01`, endDate: end };
};

/** What is left of the sales. Only figures someone entered are used. */
const Profit = () => {
  const [dates, setDates] = useState(null);
  const [month, setMonth] = useState(null); // this month so far
  const [picking, setPicking] = useState(false);
  const [report, setReport] = useState(null);
  const [costs, setCosts] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!dates) { // this month so far
      return api.get('/settings').then(({ data: { businessDate } }) => { const range = { startDate: `${businessDate.slice(0, 8)}01`, endDate: businessDate }; setMonth(range); setDates(range); })
        .catch((err) => setError(errorText(err, 'Profit could not be loaded.')));
    }
    if (dates.endDate < dates.startDate) return Promise.resolve().then(() => setError('The end date must be on or after the start date.'));
    return Promise.all([api.get('/finance/profit', { params: dates }), api.get('/finance/dish-costs')])
      .then(([profit, list]) => { setReport(profit.data); setCosts(list.data.dishes); setError(''); })
      .catch((err) => setError(errorText(err, 'Profit could not be loaded.')));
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
  const spent = statement ? Object.values(statement.byCategory).reduce((sum, amount) => sum + amount, 0) : 0;
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Profit" actions={dates && month && <Chips label="Period" options={[['this', 'This month'], ['last', 'Last month'], ['pick', 'Pick dates']]} value={picking ? 'pick' : same(dates, month) ? 'this' : same(dates, lastMonth(month)) ? 'last' : 'pick'} onChange={(id) => { setPicking(id === 'pick'); if (id !== 'pick') setDates(id === 'this' ? month : lastMonth(month)); }} />}>
        Uses only recorded sales, recorded expenses and what dishes cost: your own figure, or else the recipe at real purchase prices. Nothing is estimated.
      </PageTitle>
      {dates && (picking || !(same(dates, month) || same(dates, lastMonth(month)))) && (
        <div className="flex flex-wrap gap-3.5">
          <div><label htmlFor="profit-from" className="dx-label">From</label><input id="profit-from" type="date" value={dates.startDate} onChange={(e) => e.target.value && setDates({ ...dates, startDate: e.target.value })} className="dx-input !w-auto" /></div>
          <div><label htmlFor="profit-to" className="dx-label">To</label><input id="profit-to" type="date" value={dates.endDate} onChange={(e) => e.target.value && setDates({ ...dates, endDate: e.target.value })} className="dx-input !w-auto" /></div>
        </div>
      )}
      {error && <LoadError message={error} onRetry={load} />}
      {!report ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            <Kpi label="Sales" value={money(statement.sales)} note="After tax and refunds" />
            <Kpi label="Expenses" value={money(spent)} note="Only what was recorded" />
            <Kpi label="Left over" value={money(statement.result)} note={statement.sales > 0 ? `${Math.round((statement.result / statement.sales) * 100)}% of sales` : ''} tone={statement.result < 0 ? 'text-danger' : ''} />
            <Kpi label="You still owe suppliers" value={money(statement.owedToSuppliers)} note={statement.owedToSuppliers > 0 ? 'Not taken off yet' : 'Nothing owed'} />
          </div>
          <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-[22px] items-start">
            <div className="space-y-[22px] min-w-0">
          <section aria-label="Dishes sold" className="dx-card overflow-hidden">
            <h2 className="dx-h3 p-5">Dishes sold</h2>
            {dishes.rows.length === 0 ? <p className="dx-empty">Nothing was sold in this period.</p> : (
              <div className="dx-table-wrap"><table className="w-full text-sm">
                <thead><tr className="text-xs text-soft">{['Dish', 'Sold', 'Sales', 'Cost', 'Margin'].map((h, i) => <th key={h} scope="col" className={`px-4 sm:px-6 py-3 font-bold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                <tbody>{dishes.rows.map((d) => (
                  <tr key={dishName(d)} className="border-t border-line text-ink tabular-nums">
                    <th scope="row" className="px-4 sm:px-6 py-3 text-left font-semibold">{dishName(d)}</th>
                    <td className="px-4 sm:px-6 py-3 text-right">{d.qty}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{money(d.sales)}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{d.cost === null ? <span className="text-soft">Not known</span> : money(d.cost)}</td>
                    <td className="px-4 sm:px-6 py-3 text-right whitespace-nowrap">{d.margin === null ? <span className="text-soft">Not known</span> : <>{money(d.margin)}{d.costedSales > 0 && <span className="text-soft"> · {Math.round((d.margin / d.costedSales) * 100)}%</span>}</>}{d.margin !== null && d.costedSales !== d.sales && <span className="block text-xs text-soft">on {money(d.costedSales)} of sales</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
          <section aria-label="What dishes cost" className="dx-card overflow-hidden">
            <div className="p-5 sm:px-6"><h2 className="dx-h3">What dishes cost</h2><p className="text-sm text-soft mt-1">The ingredients of one portion. Without a figure of yours, the recipe under Stock is used. A new cost applies to sales from now on. Only you see these.</p></div>
            {costs.length === 0 && <p className="dx-empty">There are no dishes on the menu.</p>}
            <ul className="divide-y divide-line border-t border-line">
              {costs.map((d) => (
                <li key={`${d.product}-${d.variantName || ''}`} className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div className="min-w-0"><p className="text-ink font-semibold break-words">{dishName(d)}</p><p className="text-soft">Sold for {money(d.price)}</p></div>
                  <div className="flex items-center gap-4"><span className={(d.cost ?? d.recipeCost) === null ? 'text-soft' : 'text-ink font-bold'}>{(d.cost ?? d.recipeCost) === null ? 'Not known' : money(d.cost ?? d.recipeCost)}{d.recipeCost !== null && <span className="block text-xs font-normal text-soft">{d.cost === null ? 'From the recipe' : `The recipe says ${money(d.recipeCost)}`}</span>}</span>
                    <button type="button" onClick={() => { setCost(d.cost ?? ''); setEditing(d); }} aria-label={`Set the cost of ${dishName(d)}`} className="dx-btn-ghost dx-small">{d.cost === null ? 'Add cost' : 'Change'}</button></div>
                </li>
              ))}
            </ul>
          </section>
            </div>
            <div className="space-y-[22px] min-w-0">
            <Panel title="Sales less expenses">
              <Line label="Money received">{money(statement.received)}</Line>
              <Line label="Refunds">{money(-statement.refunds)}</Line>
              <Line label="Tax">{money(-statement.tax)}</Line>
              <Line strong label="Sales">{money(statement.sales)}</Line>
              {Object.entries(statement.byCategory).map(([category, amount]) => <div key={category}><Line label={category}>{money(-amount)}</Line><Progress share={amount / Math.max(...Object.values(statement.byCategory), 1)} tone="bg-gold" className="mb-2" /></div>)}
              <div className="border-t border-line mt-2 pt-2"><Line strong label="Left over">{money(statement.result)}</Line></div>
              {statement.missing.length > 0 && <p role="status" className="mt-3 text-sm text-rust">Not recorded in this period: {statement.missing.join(', ').toLowerCase()}. Until these are entered under Expenses, this is not your full profit.</p>}
              {statement.owedToSuppliers > 0 && <p role="status" className="mt-3 text-sm text-rust">You still owe suppliers {money(statement.owedToSuppliers)}. It is not taken off here until you pay it.</p>}
              {statement.mealPlansLeftOut && <p className="mt-3 text-sm text-soft">Money for meal plans is not included.</p>}
            </Panel>
            <Panel title="Margin on dishes">
              <Line label="Sales of dishes with a known cost">{money(dishes.costedSales)}</Line>
              <Line label="What those dishes cost">{money(-dishes.cost)}</Line>
              <div className="border-t border-line mt-2 pt-2"><Line strong label="Margin">{money(dishes.margin)}</Line></div>
              {dishes.uncostedSales !== 0 && <p role="status" className="mt-3 text-sm text-rust">{money(dishes.uncostedSales)} was sold without a known cost and is not in this margin.</p>}
              <p className="mt-3 text-sm text-soft">This compares dishes. It is not taken off “Left over” again, because ingredients are already counted there as expenses.</p>
            </Panel>
            </div>
          </div>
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
