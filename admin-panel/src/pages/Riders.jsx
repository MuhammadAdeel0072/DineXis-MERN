import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PackageCheck, TriangleAlert, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Chips, Item, LoadError, Notice, Rows } from '../components/ui';
import { useOrderActions } from '../hooks/useOrderActions';
import Pager from '../components/Pager';
import { errorText, FAILURE_REASONS, orderName, rupees, waitOf } from '../utils/orderText';
import { useNewest } from '../hooks/useNewest';

const person = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : 'Unknown');
const differenceText = (n) => (n === 0 ? 'Matches' : n > 0 ? `${rupees(n)} too much` : `${rupees(-n)} missing`);

/** Riders, the delivery cash they hold, and handing it in. */
const Riders = () => {
  const { can, user } = useAuth();
  const [riders, setRiders] = useState(null);
  const [hasShift, setHasShift] = useState(true);
  const [history, setHistory] = useState(null);
  const [waiting, setWaiting] = useState([]); // orders that need a rider
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [settling, setSettling] = useState(null); // { rider, payments, cashInHand }
  const [approving, setApproving] = useState(null);
  const [form, setForm] = useState({ received: '', reason: '' });
  const [busy, setBusy] = useState(false);

  const newest = useNewest();
  const load = useCallback(() => {
    const isNewest = newest();
    return Promise.all([
      api.get('/delivery/riders'), api.get('/shifts/current'),
      api.get('/delivery/settlements', { params: { page, limit: 20, ...(status && { status }) } }),
      api.get('/orders', { params: { type: 'delivery', status: 'ready,failed', limit: 50 } }).catch(() => null),
    ]).then(([list, shift, past, orders]) => {
      if (!isNewest()) return;
      setRiders(list.data.riders);
      setHasShift(Boolean(shift.data.shift));
      setHistory(past.data);
      setWaiting((orders?.data.orders || []).filter((order) => order.mayAssignRider && (!order.rider || order.status === 'DELIVERY_FAILED')));
      setError('');
    }).catch((err) => { if (isNewest()) setError(errorText(err, 'Riders could not be loaded.')); });
  }, [page, status, newest]);
  const actions = useOrderActions(load);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    const live = spaced(load);
    socket.on('orderUpdate', live);
    return () => { clearInterval(timer); live.stop(); socket.off('orderUpdate', live); };
  }, [load]);

  const run = async (work) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };
  const start = (rider) => run(async () => {
    const { data } = await api.get(`/delivery/riders/${rider._id}/cash`);
    setForm({ received: '', reason: '' });
    setSettling({ rider, ...data });
  });
  const settle = (event) => {
    event.preventDefault();
    run(async () => {
      const { data } = await api.post(`/delivery/riders/${settling.rider._id}/settle`, {
        expectedCash: settling.cashInHand, receivedCash: Number(form.received), reason: form.reason,
      });
      toast.success(data.status === 'done' ? 'Cash received' : 'Cash received. The difference needs approval.');
      setSettling(null);
    });
  };
  const approve = (event) => {
    event.preventDefault();
    run(async () => {
      await api.post(`/delivery/settlements/${approving._id}/approve`, { note: form.reason });
      toast.success('Difference approved');
      setApproving(null);
    });
  };
  const difference = settling && form.received !== '' ? Math.round((Number(form.received) - settling.cashInHand) * 100) / 100 : 0;

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Riders and cash">{riders && `${riders.filter((r) => r.available).length} working · ${rupees(riders.reduce((sum, r) => sum + r.cashInHand, 0))} with riders`}</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!hasShift && <Notice kind="warning" title="Open your cash shift before you receive cash from a rider." action={<Link to="/shifts" className="dx-btn-ghost dx-small">Open a shift</Link>} />}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-[22px] items-start">
        <div className="space-y-[22px] min-w-0">
          {!riders ? (!error && <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading riders…</span></div>) : (
            <Rows fit="s" label="Riders" empty="No riders yet. Invite one under Staff." cols="minmax(0,1.4fr) 160px 140px 160px" head={['Rider', 'Now', 'Cash in hand>', '']}
              items={riders.map((rider) => ({ key: rider._id, cells: [
                <strong key="n">{rider.name}</strong>,
                <span key="s" className={`dx-badge ${rider.activeOrders ? 'dx-badge-gold' : rider.available ? 'dx-badge-success' : ''}`}>{rider.activeOrders ? `${rider.activeOrders} ${rider.activeOrders === 1 ? 'delivery' : 'deliveries'}` : rider.available ? 'Free' : 'Not working'}</span>,
                <strong key="c">{rupees(rider.cashInHand)}</strong>,
                rider.cashInHand > 0 && rider._id !== user?._id && <button type="button" disabled={busy || !hasShift} onClick={() => start(rider)} className="dx-btn-ghost dx-small">Receive cash</button>,
              ] }))} />
          )}
          {waiting.length > 0 && (
            <Card title="Orders without a rider"><ul className="divide-y divide-line -my-2">{waiting.map((order) => {
              const failed = order.status === 'DELIVERY_FAILED';
              return <li key={order._id}><Item icon={failed ? TriangleAlert : PackageCheck} tone={failed ? 'error' : 'brand'} title={[orderName(order), order.shippingAddress?.area || order.deliveryZoneName].filter(Boolean).join(' · ')} end={<button type="button" disabled={actions.busy} onClick={() => actions.chooseRider(order)} className="dx-btn-ghost dx-small">{failed ? 'Send again' : 'Choose rider'}</button>}>{failed ? FAILURE_REASONS[order.deliveryFailures?.at(-1)?.reason] || 'Not delivered' : `Ready for ${waitOf(order)} min`}</Item></li>;
            })}</ul></Card>
          )}
          {history && (
            <Rows fit="s" label="Cash handed in" empty="Nothing here." cols="minmax(0,1.3fr) minmax(0,1.3fr) 130px minmax(0,1fr)" head={['Rider', 'Received', 'Amount>', '']}
              title={<div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-line"><h2 className="dx-h3">Cash handed in</h2><Chips label="Show" options={[['', 'All'], ['review', 'To approve'], ['done', 'Finished']]} value={status} onChange={(next) => { setStatus(next); setPage(1); }} /></div>}
              items={history.settlements.map((s) => ({ key: s._id, cells: [
                <><strong>{person(s.rider)}</strong><span className="block text-sm text-soft">{s.payments} {s.payments === 1 ? 'order' : 'orders'}</span></>,
                <span key="t" className="text-soft">{new Date(s.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}, by {person(s.receivedBy)}</span>,
                <strong key="a">{rupees(s.receivedCash)}</strong>,
                s.status === 'review' && (can('shifts.manage') && s.receivedBy?._id !== user?._id
                  ? <button type="button" onClick={() => { setForm({ received: '', reason: '' }); setApproving(s); }} className="dx-btn-ghost dx-small">Approve</button>
                  : <span className="text-sm text-soft">Waiting for someone else to approve</span>),
              ], foot: (s.difference !== 0 || s.approvedBy) && <>{s.difference !== 0 && <p className="text-danger">{differenceText(s.difference)}: {s.reason}</p>}{s.approvedBy && <p>Approved by {person(s.approvedBy)}{s.approvalNote ? `: ${s.approvalNote}` : ''}</p>}</> }))}>
              {history.pages > 1 && <Pager page={history.page} pages={history.pages} total={history.total} onPage={setPage} />}
            </Rows>
          )}
        </div>
        <Card title={settling ? `Receive cash from ${settling.rider.name}` : 'Receive cash'} action={settling && <button type="button" onClick={() => setSettling(null)} aria-label="Close" className="dx-round"><X className="w-5 h-5" aria-hidden="true" /></button>} className={`shadow-[0_10px_28px_rgba(107,66,26,0.09)] lg:sticky lg:top-4 ${settling ? 'max-lg:order-first' : 'max-lg:hidden'}`}>
          {settling ? (
          <form onSubmit={settle} className="space-y-4">
            <ul className="max-h-48 overflow-y-auto divide-y divide-line">
              {settling.payments.map((p) => <li key={p._id} className="py-2 flex justify-between gap-4 text-sm"><span className="text-soft">{p.order ? orderName(p.order) : 'Order'}</span><span className="text-ink">{rupees(p.amount)}</span></li>)}
            </ul>
            <p className="flex justify-between font-bold text-ink"><span>Should be</span><span className="dx-h2">{rupees(settling.cashInHand)}</span></p>
            <div><label htmlFor="rider-received" className="dx-label">Cash you counted (Rs.)</label>
              <input id="rider-received" autoFocus type="number" min="0" step="0.01" required value={form.received} onChange={(e) => setForm({ ...form, received: e.target.value })} className="dx-input" /></div>
            {difference !== 0 && (
              <div><p role="status" className="text-sm text-danger mb-2">{differenceText(difference)}. Someone else must approve this.</p>
                <label htmlFor="rider-reason" className="dx-label">Reason</label>
                <input id="rider-reason" required minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
            )}
            <button type="submit" disabled={busy} className="dx-btn-primary dx-big">{busy ? 'Saving…' : 'Put in my drawer'}</button>
          </form>
          ) : <p className="text-[15px] text-soft">Press “Receive cash” beside a rider. Their orders and what they should hand in appear here.</p>}
        </Card>
      </div>
      {actions.dialogs}

      {approving && (
        <Dialog title="Approve the difference" onClose={() => setApproving(null)}>
          <form onSubmit={approve} className="space-y-4">
            <p className="text-ink">{person(approving.rider)}: {differenceText(approving.difference)}. Reason given: {approving.reason}</p>
            <div><label htmlFor="approve-note" className="dx-label">Note (optional)</label>
              <input id="approve-note" data-autofocus maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
            <button type="submit" disabled={busy} className="dx-btn-primary w-full">Approve</button>
          </form>
        </Dialog>
      )}
    </div>
  );
};

export default Riders;
