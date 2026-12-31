import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Banknote } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Chips, Item, LoadError, Notice, Pairs, Rows } from '../components/ui';
import Pager from '../components/Pager';
import { errorText, orderName, rupees } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

const STATUS = { open: ['Open', 'dx-badge-info'], review: ['To approve', 'dx-badge-warning'], closed: ['Closed', 'dx-badge-success'] };
const TOTALS = [['cashSales', 'Cash sales'], ['settlements', 'From riders'], ['paidIn', 'Cash added'], ['paidOut', 'Cash taken out'], ['cashRefunds', 'Cash refunds']];
const person = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');
const time = (date) => new Date(date).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const differenceText = (n) => (n === 0 ? 'Matches' : n > 0 ? `${rupees(n)} too much` : `${rupees(-n)} missing`);

const Line = ({ label, children }) => (
  <p className="flex justify-between gap-4 text-sm"><span className="text-soft">{label}</span><span className="text-ink font-semibold text-right break-words min-w-0">{children}</span></p>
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
        {payments.length === 0 && <p className="text-sm text-soft">None.</p>}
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
  const [toApprove, setToApprove] = useState(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // { kind, shift }
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    return Promise.all([
      api.get('/shifts/current'), api.get('/shifts', { params: { page, limit: 20, ...(status && { status }) } }), isManager ? api.get('/shifts', { params: { status: 'review', limit: 20 } }) : null,
    ]).then(([current, all, review]) => {
      if (!isNewest()) return;
      setMine(current.data);
      setList(all.data);
      setToApprove(review?.data.shifts || null);
      setError('');
    }).catch((err) => { if (isNewest()) setError(errorText(err, 'Cash shifts could not be loaded.')); });
  }, [page, status, isManager, newest]);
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
    <div className="space-y-[22px]">
      <PageTitle title="Cash shifts" actions={mine && (mine.shift ? <button type="button" onClick={() => start('close')} className="dx-btn-primary">Count and close</button> : <button type="button" onClick={() => start('open')} className="dx-btn-primary">Open my shift</button>)}>
        {isManager && toApprove ? `${toApprove.length ? `${toApprove.length} to approve` : 'Nothing to approve'}` : 'Your cash drawer, from opening to counting.'}
      </PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-[22px] items-start">
        <div className="space-y-[22px] min-w-0 max-lg:order-last">
          {toApprove?.length > 0 && (
            <Card title="To approve"><ul className="divide-y divide-line -my-2">{toApprove.map((shift) => {
              const own = shift.cashier?._id === user?._id;
              const mayApprove = !own && shift.reason && shift.closedBy?._id !== user?._id;
              return <li key={shift._id}><Item icon={Banknote} tone="warning" title={<>{person(shift.cashier)}, {time(shift.closedAt)}</>} end={mayApprove ? <button type="button" onClick={() => start('approve', shift)} className="dx-btn-ghost dx-small">Approve</button> : <span className="text-sm text-soft">{shift.reason ? 'Waiting for someone else to approve' : 'Waiting for the cashier to explain'}</span>}><p>{differenceText(shift.difference)}{shift.reason ? `: ${shift.reason}` : ''}</p><p>Expected {rupees(shift.expectedCash)}, counted {rupees(shift.countedCash)}</p></Item></li>;
            })}</ul></Card>
          )}
          {!list ? (!error && <div role="status" className="dx-skeleton h-56"><span className="sr-only">Loading…</span></div>) : (
            <Rows label="Past shifts" empty="No shifts here." cols="minmax(0,1.2fr) minmax(0,1.3fr) 105px 105px 125px 125px 100px" head={['Cashier', 'Opened', 'Expected>', 'Counted>', 'Difference>', 'Status', '']}
              title={<div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-line"><h2 className="dx-h3">{isManager ? 'All shifts' : 'My shifts'}</h2><Chips label="Show" options={[['', 'All'], ['open', 'Open'], ['review', 'To approve'], ['closed', 'Closed']]} value={status} onChange={(next) => { setStatus(next); setPage(1); }} /></div>}
              items={list.shifts.map((shift) => {
                const own = shift.cashier?._id === user?._id;
                return {
                  key: shift._id,
                  cells: [
                    <strong key="p">{person(shift.cashier)}</strong>,
                    <span key="o" className="text-soft">{time(shift.openedAt)}</span>,
                    shift.expectedCash !== undefined ? rupees(shift.expectedCash) : null, shift.countedCash !== undefined ? rupees(shift.countedCash) : null,
                    shift.difference !== undefined ? <span className={shift.difference === 0 ? 'text-ok' : 'text-danger font-semibold'}>{differenceText(shift.difference)}</span> : null,
                    <span key="s" className={`dx-badge ${STATUS[shift.status][1]}`}>{STATUS[shift.status][0]}</span>,
                    <><button type="button" onClick={() => setOpen({ kind: 'details', shift })} className="dx-btn-ghost dx-small">Details</button>
                      {isManager && shift.status === 'open' && !own && <button type="button" onClick={() => start('count', shift)} className="dx-btn-ghost dx-small">Count and close</button>}</>,
                  ],
                  foot: !isManager && shift.status === 'review' ? <p>{shift.reason ? <>{shift.reason}. <span>Waiting for someone else to approve</span></> : 'Explain the difference first.'}</p> : null,
                };
              })}>
              {list.pages > 1 && <Pager page={list.page} pages={list.pages} total={list.total} onPage={setPage} />}
            </Rows>
          )}
        </div>
        {mine && (
          <div className="space-y-[22px] min-w-0">
            {mine.toExplain && <Notice kind="error" title={`Your last count did not match: ${differenceText(mine.toExplain.difference)}`} action={<button type="button" onClick={() => start('explain', mine.toExplain)} className="dx-btn-ghost dx-small">Explain</button>}>Closed {time(mine.toExplain.closedAt)}</Notice>}
            <Card title="My drawer">
              {mine.shift ? <>
                <Pairs rows={[['Open since', time(mine.shift.openedAt)], ['Opening cash', rupees(mine.shift.openingFloat)], ...(mine.shift.movements || []).map((m) => [m.reason, `${m.type === 'out' ? '−' : '+'}${rupees(m.amount)}`])]} />
                {mine.unpaidOrders > 0 && <Notice kind="warning" className="mt-4">{mine.unpaidOrders} counter {mine.unpaidOrders === 1 ? 'order is' : 'orders are'} not paid yet.</Notice>}
                <p className="text-sm text-soft my-4">What should be in it is shown after you count.</p>
                <div className="space-y-2.5"><button type="button" onClick={() => start('in')} className="dx-btn-ghost w-full">Add cash</button><button type="button" onClick={() => start('out')} className="dx-btn-ghost w-full">Take cash out</button></div>
              </> : <p className="text-[15px] text-soft">You have no open shift. Open one before you take cash.</p>}
            </Card>
          </div>
        )}
      </div>

      {open && (
        <Dialog title={TITLE[open.kind]} onClose={() => setOpen(null)}>
          {open.kind === 'details' ? <ShiftDetails id={open.shift._id} /> : open.kind === 'matches' ? (
            <p className="text-ink">Your count of {rupees(open.shift.countedCash)} matches. Thank you.</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {open.kind === 'close' && <p className="text-sm text-soft">Count all the cash in the drawer first. You cannot change the count afterwards.</p>}
              {open.kind === 'count' && <p className="text-sm text-soft">Use this when {person(open.shift.cashier)} left without closing. If the count does not match, a third person must approve it.</p>}
              {open.kind === 'out' && <p className="text-sm text-soft">Did you buy something? <Link to="/expenses" className="text-rust underline font-bold">Record it as an expense</Link> instead, so it counts in the reports.</p>}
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
