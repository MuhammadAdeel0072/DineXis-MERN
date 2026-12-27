import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import { errorText } from '../utils/orderText';
import { accountName, CATEGORIES, dayName, money, personName } from '../utils/moneyText';

const EMPTY = { title: '', amount: '', category: '', paidFrom: '', day: '', supplier: '', reference: '' };

const Field = ({ id, label, children }) => <div><label htmlFor={id} className="dx-label">{label}</label>{children}</div>;

/** Money spent. Entries are never edited: a wrong one is cancelled and entered again. */
const Expenses = () => {
  const { can } = useAuth();
  const manages = can('expenses.manage');
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState({ startDate: '', endDate: '', category: '' });
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [hasShift, setHasShift] = useState(false);
  const [today, setToday] = useState('');
  const [form, setForm] = useState(null); // a new expense
  const [cancelling, setCancelling] = useState(null);
  const [why, setWhy] = useState({ reason: '', cashReturned: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = Object.fromEntries(Object.entries({ page, limit: 20, ...filter }).filter(([, value]) => value));
      const [list, shift, settings] = await Promise.all([api.get('/expenses', { params }), api.get('/shifts/current'), api.get('/settings')]);
      setData(list.data);
      setHasShift(Boolean(shift.data.shift));
      setToday(settings.data.businessDate);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Expenses could not be loaded.'));
    }
  }, [page, filter]);
  useEffect(() => { load(); }, [load]);

  const narrow = (change) => { setFilter({ ...filter, ...change }); setPage(1); };
  const set = (change) => setForm({ ...form, ...change });
  const start = () => setForm({ ...EMPTY, paidFrom: manages ? '' : 'drawer', requestId: `${Date.now()}-${Math.random().toString(36).slice(2)}` });
  const run = async (work, done, close) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      toast.success(done);
      close();
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };
  const save = (event) => {
    event.preventDefault();
    const { day, ...rest } = form;
    run(() => api.post('/expenses', { ...rest, amount: Number(form.amount), ...(day && form.paidFrom !== 'drawer' && { day }) }), 'Expense recorded', () => setForm(null));
  };
  const counted = cancelling?.paidFrom === 'drawer' && cancelling.shift?.status !== 'open';
  const cancel = (event) => {
    event.preventDefault();
    run(() => api.post(`/expenses/${cancelling._id}/void`, { reason: why.reason, ...(counted && { cashReturned: why.cashReturned === 'yes' }) }), 'Expense cancelled', () => setCancelling(null));
  };
  const drawerBlocked = form?.paidFrom === 'drawer' && !hasShift;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Expenses</h1>
          <p className="text-muted mt-2 text-sm">{manages ? 'Everything the restaurant paid for.' : 'What you paid for from your cash drawer.'}</p>
        </div>
        <button type="button" onClick={start} className="dx-btn-primary">Record an expense</button>
      </header>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}

      <section aria-label="Expenses" className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="p-4 sm:px-6 flex flex-wrap items-end gap-3 border-b border-white/5">
          <div><label htmlFor="expense-from" className="dx-label">From</label><input id="expense-from" type="date" max={filter.endDate || undefined} value={filter.startDate} onChange={(e) => narrow({ startDate: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
          <div><label htmlFor="expense-to" className="dx-label">To</label><input id="expense-to" type="date" min={filter.startDate || undefined} value={filter.endDate} onChange={(e) => narrow({ endDate: e.target.value })} className="dx-input !w-auto [color-scheme:dark]" /></div>
          <div><label htmlFor="expense-filter" className="dx-label">Category</label>
            <select id="expense-filter" value={filter.category} onChange={(e) => narrow({ category: e.target.value })} className="dx-input !w-auto">
              <option value="">All</option>{CATEGORIES.filter((c) => c !== 'Salary' || can('owner')).map((c) => <option key={c}>{c}</option>)}
            </select></div>
          {data && <p className="ml-auto text-right text-sm text-muted">Total<strong className="block text-xl text-gold">{money(data.sum)}</strong></p>}
        </div>
        {!data ? (!error && <div role="status" className="dx-skeleton h-40 m-4"><span className="sr-only">Loading…</span></div>) : (
          <>
            {data.expenses.length === 0 && <p className="dx-empty">No expenses here.</p>}
            <ul className="divide-y divide-white/5">
              {data.expenses.map((e) => (
                <li key={e._id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-bold text-soft-white break-words">{e.title} <span className="dx-badge ml-2">{e.category}</span>{e.voidedAt && <span className="dx-badge dx-badge-error ml-2">Cancelled</span>}</p>
                    <p className="text-sm text-muted break-words">{e.day ? dayName(e.day) : new Date(e.date).toLocaleDateString()} · {e.paidFrom === 'drawer' ? 'Cash drawer' : accountName(e.paidFrom)}{e.supplier ? ` · ${e.supplier}` : ''}{e.reference ? ` · bill ${e.reference}` : ''}{e.addedBy ? ` · recorded by ${personName(e.addedBy)}` : ''}</p>
                    {e.voidedAt && <p className="text-sm text-muted break-words">Cancelled by {personName(e.voidedBy)}: {e.voidReason}</p>}
                  </div>
                  <div className="flex items-center gap-4">
                    <p className={`font-bold ${e.voidedAt ? 'line-through text-muted' : 'text-soft-white'}`}>{money(e.amount)}</p>
                    {manages && !e.voidedAt && <button type="button" onClick={() => { setWhy({ reason: '', cashReturned: '' }); setCancelling(e); }} aria-label={`Cancel ${e.title}`} className="dx-btn-ghost text-xs">Cancel</button>}
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </section>

      {form && (
        <Dialog title="Record an expense" onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            <Field id="expense-title" label="What was it for?"><input id="expense-title" data-autofocus required minLength={2} maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })} className="dx-input" /></Field>
            <Field id="expense-amount" label="Amount (Rs.)"><input id="expense-amount" type="number" min="0.01" step="0.01" required value={form.amount} onChange={(e) => set({ amount: e.target.value })} className="dx-input" /></Field>
            <Field id="expense-category" label="Type of expense">
              <select id="expense-category" required value={form.category} onChange={(e) => set({ category: e.target.value })} className="dx-input">
                <option value="">Choose</option>{CATEGORIES.filter((c) => c !== 'Salary' || can('owner')).map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            {manages && (
              <Field id="expense-account" label="Paid from">
                <select id="expense-account" required value={form.paidFrom} onChange={(e) => set({ paidFrom: e.target.value })} className="dx-input">
                  <option value="">Choose</option>{['drawer', 'EasyPaisa', 'JazzCash', 'Bank', 'other_cash'].map((a) => <option key={a} value={a}>{accountName(a)}</option>)}
                </select>
              </Field>
            )}
            {drawerBlocked && <p role="status" className="text-sm text-gold">Open your cash shift before you take money from the drawer. <Link to="/shifts" className="underline font-bold">Open a shift</Link></p>}
            {manages && form.paidFrom && form.paidFrom !== 'drawer' && (
              <Field id="expense-day" label="Day it belongs to"><input id="expense-day" type="date" max={today} value={form.day} onChange={(e) => set({ day: e.target.value })} aria-describedby="expense-day-hint" className="dx-input [color-scheme:dark]" />
                <p id="expense-day-hint" className="text-xs text-muted mt-1">Leave empty for today. Closed days cannot be changed.</p></Field>
            )}
            <Field id="expense-supplier" label="Paid to (optional)"><input id="expense-supplier" maxLength={120} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} className="dx-input" /></Field>
            <Field id="expense-reference" label="Bill or transfer number (optional)"><input id="expense-reference" maxLength={100} value={form.reference} onChange={(e) => set({ reference: e.target.value })} className="dx-input" /></Field>
            <button type="submit" disabled={busy || drawerBlocked} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save expense'}</button>
          </form>
        </Dialog>
      )}
      {cancelling && (
        <Dialog title="Cancel this expense?" onClose={() => setCancelling(null)}>
          <form onSubmit={cancel} className="space-y-4">
            <p className="text-soft-white">{cancelling.title}, {money(cancelling.amount)}. It stays in the list, marked as cancelled.</p>
            {cancelling.paidFrom === 'drawer' && !counted && <p className="text-sm text-muted">Put the {money(cancelling.amount)} back into the drawer it came from.</p>}
            {counted && (
              <Field id="cancel-cash" label="Did the cash come back?">
                <select id="cancel-cash" required value={why.cashReturned} onChange={(e) => setWhy({ ...why, cashReturned: e.target.value })} className="dx-input">
                  <option value="">Choose</option><option value="yes">Yes, I put it in my drawer</option><option value="no">No, it never left the first drawer</option>
                </select>
              </Field>
            )}
            <Field id="cancel-reason" label="Reason"><input id="cancel-reason" data-autofocus required minLength={3} maxLength={300} value={why.reason} onChange={(e) => setWhy({ ...why, reason: e.target.value })} className="dx-input" /></Field>
            <button type="submit" disabled={busy} className="dx-btn-danger w-full">{busy ? 'Saving…' : 'Cancel the expense'}</button>
          </form>
        </Dialog>
      )}
    </div>
  );
};

export default Expenses;
