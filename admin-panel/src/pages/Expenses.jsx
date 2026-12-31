import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { LoadError, Notice, Rows } from '../components/ui';
import Pager from '../components/Pager';
import { errorText } from '../utils/orderText';
import { accountName, CATEGORIES, dayName, money, personName } from '../utils/moneyText';
import { useNewest } from '../hooks/useNewest';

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

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    const params = Object.fromEntries(Object.entries({ page, limit: 20, ...filter }).filter(([, value]) => value));
    return Promise.all([api.get('/expenses', { params }), api.get('/shifts/current'), api.get('/settings')]).then(([list, shift, settings]) => {
      if (!isNewest()) return;
      setData(list.data);
      setHasShift(Boolean(shift.data.shift));
      setToday(settings.data.businessDate);
      setError('');
    }).catch((err) => { if (isNewest()) setError(errorText(err, 'Expenses could not be loaded.')); });
  }, [page, filter, newest]);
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
    <div className="space-y-[22px]">
      <PageTitle title="Expenses" actions={<button type="button" onClick={start} className="dx-btn-primary"><Plus className="w-5 h-5" aria-hidden="true" />Record an expense</button>}>{manages ? 'Everything the restaurant paid for.' : 'What you paid for from your cash drawer.'}{data && <> <strong className="text-ink">Total {money(data.sum)}</strong></>}</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      <div className="grid sm:grid-cols-3 gap-3.5">
        <Field id="expense-from" label="From"><input id="expense-from" type="date" max={filter.endDate || undefined} value={filter.startDate} onChange={(e) => narrow({ startDate: e.target.value })} className="dx-input" /></Field>
        <Field id="expense-to" label="To"><input id="expense-to" type="date" min={filter.startDate || undefined} value={filter.endDate} onChange={(e) => narrow({ endDate: e.target.value })} className="dx-input" /></Field>
        <Field id="expense-filter" label="Category"><select id="expense-filter" value={filter.category} onChange={(e) => narrow({ category: e.target.value })} className="dx-input">
          <option value="">All</option>{CATEGORIES.filter((c) => c !== 'Salary' || can('owner')).map((c) => <option key={c}>{c}</option>)}
        </select></Field>
      </div>
      {!data ? (!error && <div role="status" className="dx-skeleton h-56"><span className="sr-only">Loading…</span></div>) : (
        <Rows label="Expenses" empty="No expenses here." cols="minmax(0,1.8fr) 130px 130px 140px minmax(0,1fr) 130px 100px" head={['What for', 'Category', 'Day', 'Paid from', 'By', 'Amount>', '']}
          items={data.expenses.map((e) => ({
            key: e._id, faded: Boolean(e.voidedAt),
            cells: [
              <><strong>{e.title}</strong>{e.voidedAt && <span className="dx-badge dx-badge-error ml-2">Cancelled</span>}{(e.supplier || e.reference) && <span className="block text-sm text-soft">{[e.supplier, e.reference && `bill ${e.reference}`].filter(Boolean).join(' · ')}</span>}</>,
              e.category, e.day ? dayName(e.day, { day: 'numeric', month: 'short', year: 'numeric' }) : new Date(e.date).toLocaleDateString('en-GB'), e.paidFrom === 'drawer' ? 'Drawer' : accountName(e.paidFrom), e.addedBy ? personName(e.addedBy) : null,
              <strong key="a" className={`whitespace-nowrap ${e.voidedAt ? 'line-through font-normal' : ''}`}>{money(e.amount)}</strong>,
              manages && !e.voidedAt && <button type="button" onClick={() => { setWhy({ reason: '', cashReturned: '' }); setCancelling(e); }} aria-label={`Cancel ${e.title}`} className="dx-btn-ghost dx-small">Cancel</button>,
            ],
            foot: e.voidedAt && <p>Cancelled by {personName(e.voidedBy)}: {e.voidReason}</p>,
          }))}>
          {data.pages > 1 && <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
        </Rows>
      )}
      <Notice title="An expense is never deleted">A mistake is cancelled with a reason and stays on record.</Notice>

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
            {drawerBlocked && <p role="status" className="text-sm text-rust">Open your cash shift before you take money from the drawer. <Link to="/shifts" className="underline font-bold">Open a shift</Link></p>}
            {manages && form.paidFrom && form.paidFrom !== 'drawer' && (
              <Field id="expense-day" label="Day it belongs to"><input id="expense-day" type="date" max={today} value={form.day} onChange={(e) => set({ day: e.target.value })} aria-describedby="expense-day-hint" className="dx-input" />
                <p id="expense-day-hint" className="text-xs text-soft mt-1">Leave empty for today. Closed days cannot be changed.</p></Field>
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
            <p className="text-ink">{cancelling.title}, {money(cancelling.amount)}. It stays in the list, marked as cancelled.</p>
            {cancelling.paidFrom === 'drawer' && !counted && <p className="text-sm text-soft">Put the {money(cancelling.amount)} back into the drawer it came from.</p>}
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
