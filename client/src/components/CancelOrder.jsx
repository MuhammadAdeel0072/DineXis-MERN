import { useState } from 'react';
import toast from 'react-hot-toast';
import { cancelOrder } from '../services/orderService';
import { numberOf } from '../utils/orderText';
import { Sheet } from './ui';

/** Asks once more, then cancels. */
const CancelOrder = ({ order, onDone, className = 'dx-btn-danger dx-small', children = 'Cancel' }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    if (busy) return;
    setBusy(true);
    try { await cancelOrder(order._id || order.orderId); toast.success('Your order was cancelled'); } catch (error) { toast.error(error.response?.data?.message || 'This order could not be cancelled'); } finally { setBusy(false); setOpen(false); await onDone(); }
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{children}</button>
      <Sheet open={open} title={`Cancel order ${numberOf(order)}?`} onClose={() => { if (!busy) setOpen(false); }}>
        <p className="dx-help mb-5">The kitchen has not started yet, so you can still cancel. If you already paid, the restaurant returns your money.</p>
        <div className="space-y-3">
          <button type="button" onClick={cancel} disabled={busy} className="dx-btn-danger w-full">{busy ? 'Cancelling…' : 'Yes, cancel order'}</button>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} className="dx-btn-ghost w-full">Keep my order</button>
        </div>
      </Sheet>
    </>
  );
};

export default CancelOrder;
