import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import { spaced } from '../utils/spaced';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import { errorText, orderName, rupees } from '../utils/orderText';

const person = (p) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : 'Unknown');
const differenceText = (n) => (n === 0 ? 'Matches' : n > 0 ? `${rupees(n)} too much` : `${rupees(-n)} missing`);

/** Riders, the delivery cash they hold, and handing it in. */
const Riders = () => {
  const { can, user } = useAuth();
  const [riders, setRiders] = useState(null);
  const [hasShift, setHasShift] = useState(true);
  const [history, setHistory] = useState(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [settling, setSettling] = useState(null); // { rider, payments, cashInHand }
  const [approving, setApproving] = useState(null);
  const [form, setForm] = useState({ received: '', reason: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, shift, past] = await Promise.all([
        api.get('/delivery/riders'), api.get('/shifts/current'),
        api.get('/delivery/settlements', { params: { page, limit: 20, ...(status && { status }) } }),
      ]);
      setRiders(list.data.riders);
      setHasShift(Boolean(shift.data.shift));
      setHistory(past.data);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Riders could not be loaded.'));
    }
  }, [page, status]);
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
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Riders <span className="text-gold">and cash</span></h1>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {!hasShift && <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">Open your cash shift before you receive cash from a rider. <Link to="/shifts" className="text-gold font-bold underline">Open a shift</Link></p>}

      {!riders ? (!error && <div role="status" className="dx-skeleton h-40"><span className="sr-only">Loading riders…</span></div>) : (
        <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {riders.length === 0 && <li className="dx-empty">No riders yet. Invite one under Staff.</li>}
          {riders.map((rider) => (
            <li key={rider._id} className="glass rounded-2xl border border-white/10 p-5 space-y-3">
              <div className="flex justify-between gap-3">
                <p className="font-bold text-soft-white break-words min-w-0">{rider.name}</p>
                <span className={`dx-badge ${rider.available ? 'dx-badge-success' : 'dx-badge-warning'}`}>{rider.available ? 'Working' : 'Not working'}</span>
              </div>
              <p className="text-sm text-muted">{rider.activeOrders} open {rider.activeOrders === 1 ? 'delivery' : 'deliveries'}</p>
              <p className="text-sm text-muted">Cash in hand <strong className="block text-2xl text-gold">{rupees(rider.cashInHand)}</strong></p>
              {rider.cashInHand > 0 && rider._id !== user?._id && <button type="button" disabled={busy || !hasShift} onClick={() => start(rider)} className="dx-btn-primary w-full disabled:opacity-40">Receive cash</button>}
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="settlements" className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/5">
          <h2 id="settlements" className="font-bold text-soft-white">Cash handed in</h2>
          <select aria-label="Show" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="dx-input !w-auto">
            <option value="">All</option><option value="review">To approve</option><option value="done">Finished</option>
          </select>
        </div>
        {history && (
          <>
            {history.settlements.length === 0 && <p className="dx-empty">Nothing here.</p>}
            <ul className="divide-y divide-white/5">
              {history.settlements.map((s) => (
                <li key={s._id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-bold text-soft-white break-words">{person(s.rider)}: {rupees(s.receivedCash)} <span className="text-sm text-muted font-normal">for {s.payments} {s.payments === 1 ? 'order' : 'orders'}</span></p>
                    <p className="text-sm text-muted">{new Date(s.createdAt).toLocaleString()}, received by {person(s.receivedBy)}</p>
                    {s.difference !== 0 && <p className="text-sm text-error break-words">{differenceText(s.difference)}: {s.reason}</p>}
                    {s.approvedBy && <p className="text-sm text-muted break-words">Approved by {person(s.approvedBy)}{s.approvalNote ? `: ${s.approvalNote}` : ''}</p>}
                  </div>
                  {s.status === 'review' && (can('shifts.manage') && s.receivedBy?._id !== user?._id
                    ? <button type="button" onClick={() => { setForm({ received: '', reason: '' }); setApproving(s); }} className="dx-btn-primary text-xs">Approve</button>
                    : <span className="text-xs text-muted">Waiting for someone else to approve</span>)}
                </li>
              ))}
            </ul>
            <Pager page={history.page} pages={history.pages} total={history.total} onPage={setPage} />
          </>
        )}
      </section>

      {settling && (
        <Dialog title={`Cash from ${settling.rider.name}`} onClose={() => setSettling(null)}>
          <form onSubmit={settle} className="space-y-4">
            <ul className="max-h-48 overflow-y-auto divide-y divide-white/5">
              {settling.payments.map((p) => <li key={p._id} className="py-2 flex justify-between gap-4 text-sm"><span className="text-muted">{p.order ? orderName(p.order) : 'Order'}</span><span className="text-soft-white">{rupees(p.amount)}</span></li>)}
            </ul>
            <p className="flex justify-between font-bold text-soft-white"><span>Should be</span><span className="text-gold">{rupees(settling.cashInHand)}</span></p>
            <div><label htmlFor="rider-received" className="dx-label">Cash you counted (Rs.)</label>
              <input id="rider-received" data-autofocus type="number" min="0" step="0.01" required value={form.received} onChange={(e) => setForm({ ...form, received: e.target.value })} className="dx-input" /></div>
            {difference !== 0 && (
              <div><p role="status" className="text-sm text-error mb-2">{differenceText(difference)}. Someone else must approve this.</p>
                <label htmlFor="rider-reason" className="dx-label">Reason</label>
                <input id="rider-reason" required minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
            )}
            <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Put in my drawer'}</button>
          </form>
        </Dialog>
      )}
      {approving && (
        <Dialog title="Approve the difference" onClose={() => setApproving(null)}>
          <form onSubmit={approve} className="space-y-4">
            <p className="text-soft-white">{person(approving.rider)}: {differenceText(approving.difference)}. Reason given: {approving.reason}</p>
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
