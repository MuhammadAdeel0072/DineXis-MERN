import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import { errorText, orderName, rupees } from '../utils/orderText';

const STATUS = { open: ['Open', 'dx-badge-info'], review: ['To approve', 'dx-badge-warning'], closed: ['Closed', 'dx-badge-success'] };
const TOTALS = [['cashSales', 'Cash sales'], ['settlements', 'From riders'], ['paidIn', 'Cash added'], ['paidOut', 'Cash taken out'], ['cashRefunds', 'Cash refunds']];
const person = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');
const time = (date) => new Date(date).toLocaleString();
const differenceText = (n) => (n === 0 ? 'Matches' : n > 0 ? `${rupees(n)} too much` : `${rupees(-n)} missing`);

const Line = ({ label, children }) => (
  <p className="flex justify-between gap-4 text-sm"><span className="text-muted">{label}</span><span className="text-soft-white font-semibold text-right break-words min-w-0">{children}</span></p>
);

const ShiftDetails = ({ id }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/shifts/${id}`).then((res) => setData(res.data)).catch((err) => setError(errorText(err, 'The shift could not be loaded.'))); }, [id]);
  if (error) return <p role="alert" className="dx-alert-error">{error}</p>;
  if (!data) return <div role="status" className="dx-skeleton h-48"><span className="sr-only">Loading…</span></div>;
  const { shift, payments, refunds, settlements } = data;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Line label="Opened">{time(shift.openedAt)}</Line>
        {shift.closedAt && <Line label="Closed">{time(shift.closedAt)}</Line>}
        <Line label="Opening cash">{rupees(shift.openingFloat)}</Line>
        {shift.totals && TOTALS.map(([key, label]) => <Line key={key} label={label}>{rupees(shift.totals[key])}</Line>)}
        {shift.expectedCash !== undefined && <Line label="Expected cash">{rupees(shift.expectedCash)}</Line>}
        {shift.countedCash !== undefined && <Line label="Counted cash">{rupees(shift.countedCash)}</Line>}
        {shift.difference !== undefined && <Line label="Difference">{differenceText(shift.difference)}</Line>}
        {shift.closedBy && <Line label="Counted by">{person(shift.closedBy)}</Line>}
        {shift.reason && <Line label="Reason">{shift.reason}</Line>}
        {shift.approvedBy && <Line label="Approved by">{person(shift.approvedBy)}{shift.approvalNote ? `: ${shift.approvalNote}` : ''}</Line>}
      </div>
      {shift.movements.length > 0 && <div><h3 className="dx-label">Cash added or taken out</h3>{shift.movements.map((m) => <Line key={m._id} label={m.reason}>{m.type === 'out' ? '−' : '+'}{rupees(m.amount)}</Line>)}</div>}
      <div><h3 className="dx-label">Cash payments</h3>
        {payments.length === 0 && <p className="text-sm text-muted">None.</p>}
        {payments.map((p) => <Line key={p._id} label={`${p.order ? orderName(p.order) : 'Order'} · ${new Date(p.paidAt).toLocaleTimeString()}`}>{rupees(p.amount)}</Line>)}
      </div>
      {settlements.length > 0 && <div><h3 className="dx-label">Cash from riders</h3>{settlements.map((s) => <Line key={s._id} label={person(s.rider)}>{rupees(s.receivedCash)}</Line>)}</div>}
      {refunds.length > 0 && <div><h3 className="dx-label">Cash refunds</h3>{refunds.map((r) => <Line key={r._id} label={`${r.order ? orderName(r.order) : 'Order'}: ${r.reason}`}>−{rupees(r.amount)}</Line>)}</div>}
    </div>
  );
};

const CashShifts = () => {
  const { can, user } = useAuth();
  const isManager = can('shifts.manage');
  const [mine, setMine] = useState(null);
  const [list, setList] = useState(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // { kind, shift }
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [current, all] = await Promise.all([api.get('/shifts/current'), api.get('/shifts', { params: { page, limit: 20, ...(status && { status }) } })]);
      setMine(current.data);
      setList(all.data);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Cash shifts could not be loaded.'));
    }
  }, [page, status]);
  useEffect(() => { load(); }, [load]);

  const start = (kind, shift) => { setForm({ amount: '', reason: '' }); setOpen({ kind, shift }); };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const { kind, shift } = open;
    const amount = Number(form.amount);
    try {
      if (kind === 'open') { await api.post('/shifts', { openingFloat: amount }); toast.success('Shift opened'); }
      if (kind === 'in' || kind === 'out') { await api.post('/shifts/current/movements', { type: kind, amount, reason: form.reason }); toast.success('Recorded'); }
      if (kind === 'explain') { await api.post(`/shifts/${shift._id}/reason`, { reason: form.reason }); toast.success('Sent for approval'); }
      if (kind === 'approve') { await api.post(`/shifts/${shift._id}/approve`, { note: form.reason }); toast.success('Difference approved'); }
      if (kind === 'count') { await api.post(`/shifts/${shift._id}/close`, { countedCash: amount, reason: form.reason }); toast.success('Drawer counted and closed'); }
      if (kind === 'close') {
        const { data } = await api.post('/shifts/current/close', { countedCash: amount });
        setForm({ amount: '', reason: '' });
        setOpen({ kind: data.difference === 0 ? 'matches' : 'explain', shift: data });
      } else setOpen(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not save'));
    } finally {
      setBusy(false);
      load();
    }
  };

  const AMOUNT = { open: 'Cash in the drawer now (Rs.)', close: 'Cash you counted (Rs.)', count: 'Cash you counted (Rs.)', in: 'Amount (Rs.)', out: 'Amount (Rs.)' };
  const TITLE = { open: 'Open my shift', close: 'Close my shift', count: 'Count this drawer', in: 'Add cash', out: 'Take cash out', explain: 'Explain the difference', approve: 'Approve the difference', matches: 'Shift closed', details: 'Cash shift' };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Cash <span className="text-gold">Shifts</span></h1>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}

      {mine && (
        <section aria-label="My shift" className="glass rounded-3xl border border-white/10 p-5 sm:p-6 space-y-4">
          {mine.shift ? (
            <>
              <p className="text-soft-white">Your shift is open since <strong>{time(mine.shift.openedAt)}</strong>, with {rupees(mine.shift.openingFloat)} in the drawer at the start.</p>
              {mine.unpaidOrders > 0 && <p className="text-sm text-gold">{mine.unpaidOrders} counter {mine.unpaidOrders === 1 ? 'order is' : 'orders are'} not paid yet.</p>}
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => start('in')} className="dx-btn-ghost">Add cash</button>
                <button type="button" onClick={() => start('out')} className="dx-btn-ghost">Take cash out</button>
                <button type="button" onClick={() => start('close')} className="dx-btn-primary">Count and close</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-soft-white">You have no open shift. Open one before you take cash.</p>
              <button type="button" onClick={() => start('open')} className="dx-btn-primary">Open my shift</button>
            </>
          )}
          {mine.toExplain && (
            <div className="dx-alert-error" role="alert">
              <p className="flex-1 text-sm">Your shift closed on {time(mine.toExplain.closedAt)} did not match: {differenceText(mine.toExplain.difference)}.</p>
              <button type="button" onClick={() => start('explain', mine.toExplain)} className="dx-btn-ghost shrink-0">Explain</button>
            </div>
          )}
        </section>
      )}

      <section aria-label="Past shifts" className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/5">
          <h2 className="font-bold text-soft-white">{isManager ? 'All shifts' : 'My shifts'}</h2>
          <select aria-label="Show" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="dx-input !w-auto">
            <option value="">All</option><option value="open">Open</option><option value="review">To approve</option><option value="closed">Closed</option>
          </select>
        </div>
        {!list ? (!error && <div role="status" className="dx-skeleton h-40 m-4"><span className="sr-only">Loading…</span></div>) : (
          <>
            {list.shifts.length === 0 && <p className="dx-empty">No shifts here.</p>}
            <ul className="divide-y divide-white/5">
              {list.shifts.map((shift) => {
                const own = shift.cashier?._id === user?._id;
                return (
                  <li key={shift._id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-bold text-soft-white break-words">{person(shift.cashier)} <span className={`dx-badge ${STATUS[shift.status][1]} ml-2`}>{STATUS[shift.status][0]}</span></p>
                      <p className="text-sm text-muted">{time(shift.openedAt)}{shift.closedAt ? ` to ${time(shift.closedAt)}` : ''}</p>
                      {shift.difference !== undefined && <p className={`text-sm ${shift.difference === 0 ? 'text-success' : 'text-error'}`}>{differenceText(shift.difference)}{shift.reason ? `: ${shift.reason}` : ''}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setOpen({ kind: 'details', shift })} className="dx-btn-ghost text-xs">Details</button>
                      {isManager && shift.status === 'open' && !own && <button type="button" onClick={() => start('count', shift)} className="dx-btn-ghost text-xs">Count and close</button>}
                      {isManager && shift.status === 'review' && !own && shift.reason && shift.closedBy?._id !== user?._id && <button type="button" onClick={() => start('approve', shift)} className="dx-btn-primary text-xs">Approve</button>}
                      {shift.status === 'review' && !shift.reason && !own && <span className="text-xs text-muted self-center">Waiting for the cashier to explain</span>}
                      {shift.status === 'review' && shift.reason && (own || shift.closedBy?._id === user?._id) && <span className="text-xs text-muted self-center">Waiting for someone else to approve</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pager page={list.page} pages={list.pages} total={list.total} onPage={setPage} />
          </>
        )}
      </section>

      {open && (
        <Dialog title={TITLE[open.kind]} onClose={() => setOpen(null)}>
          {open.kind === 'details' ? <ShiftDetails id={open.shift._id} /> : open.kind === 'matches' ? (
            <p className="text-soft-white">Your count of {rupees(open.shift.countedCash)} matches. Thank you.</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {open.kind === 'close' && <p className="text-sm text-muted">Count all the cash in the drawer first. You cannot change the count afterwards.</p>}
              {open.kind === 'count' && <p className="text-sm text-muted">Use this when {person(open.shift.cashier)} left without closing. If the count does not match, a third person must approve it.</p>}
              {open.kind === 'out' && <p className="text-sm text-muted">Did you buy something? <Link to="/expenses" className="text-gold underline font-bold">Record it as an expense</Link> instead, so it counts in the reports.</p>}
              {['explain', 'approve'].includes(open.kind) && (
                <div className="space-y-2">
                  <Line label="Expected">{rupees(open.shift.expectedCash)}</Line>
                  <Line label="Counted">{rupees(open.shift.countedCash)}</Line>
                  <Line label="Difference">{differenceText(open.shift.difference)}</Line>
                  {open.kind === 'approve' && <Line label="Reason given">{open.shift.reason}</Line>}
                </div>
              )}
              {AMOUNT[open.kind] && (
                <div><label htmlFor="shift-amount" className="dx-label">{AMOUNT[open.kind]}</label>
                  <input id="shift-amount" data-autofocus type="number" min={['open', 'close', 'count'].includes(open.kind) ? 0 : 0.01} step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="dx-input" /></div>
              )}
              {['in', 'out', 'explain', 'approve', 'count'].includes(open.kind) && (
                <div><label htmlFor="shift-reason" className="dx-label">{open.kind === 'approve' ? 'Note (optional)' : open.kind === 'count' ? 'Why are you counting it?' : 'Reason'}</label>
                  <input id="shift-reason" required={open.kind !== 'approve'} minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
              )}
              <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : { open: 'Open shift', close: 'Close shift', count: 'Close this shift', in: 'Record', out: 'Record', explain: 'Send for approval', approve: 'Approve' }[open.kind]}</button>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
};

export default CashShifts;
