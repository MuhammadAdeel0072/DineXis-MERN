import { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from '../components/Dialog';
import { FailureDialog, RiderDialog } from '../components/DeliveryDialogs';
import { errorText, orderName, orderType, rupees, statusLabel } from '../utils/orderText';

// Riders record these steps themselves from the rider app.
// A failed delivery needs a reason, so it has its own dialog.
const RIDER_STEPS = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'];
export const stepsOf = (order) => (order.nextStatuses || []).filter((to) => !['CANCELLED', 'DELIVERY_FAILED'].includes(to) && !RIDER_STEPS.includes(to));
export const actionLabel = (order, to) => {
  if (to === 'RECEIVED') return 'Accept';
  if (to === 'PREPARING') return 'Send to kitchen';
  if (to === 'READY_FOR_DELIVERY') return 'Mark ready';
  if (to === 'DISPATCHED') return 'Offer to riders';
  if (to === 'DELIVERED') return orderType(order) === 'Delivery' ? 'Mark delivered' : 'Hand over';
  return statusLabel(to);
};

/** Everything staff can do with an order. `dialogs` belongs on the page. */
export const useOrderActions = (reload) => {
  const [busyId, setBusyId] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [delivery, setDelivery] = useState(null); // { kind: 'rider' | 'failed', order }

  const change = async (order, work, done) => {
    if (busyId) return false;
    setBusyId(order._id);
    try {
      await work();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(errorText(err, 'Could not change this order'));
      return false;
    } finally {
      setBusyId(null);
      reload(); // also after a refusal: someone else may have changed it
    }
  };
  const moveTo = (order, status) => change(order, () => api.put(`/orders/${order._id}/status`, { status }), `${orderName(order)}: ${statusLabel(status)}`);
  const setPriority = (order, priority) => change(order, () => api.patch(`/orders/${order._id}/priority`, { priority }), `${orderName(order)} is now ${priority}`);
  const saveDelivery = async (body) => {
    const { kind, order } = delivery;
    const done = kind === 'rider'
      ? await change(order, () => api.put(`/orders/${order._id}/rider`, body), `${orderName(order)}: rider changed`)
      : await change(order, () => api.post(`/orders/${order._id}/delivery-failed`, body), `${orderName(order)}: not delivered`);
    if (done) setDelivery(null);
  };
  const confirmCancel = async (event) => {
    event.preventDefault();
    if (await change(cancelling, () => api.post(`/orders/${cancelling._id}/cancel`, { reason }), `${orderName(cancelling)} cancelled`)) setCancelling(null);
  };

  const dialogs = (
    <>
      {delivery?.kind === 'rider' && <RiderDialog order={delivery.order} busy={Boolean(busyId)} onSave={saveDelivery} onClose={() => setDelivery(null)} />}
      {delivery?.kind === 'failed' && <FailureDialog order={delivery.order} busy={Boolean(busyId)} onSave={saveDelivery} onClose={() => setDelivery(null)} />}
      {cancelling && (
        <Dialog title={`Cancel ${orderName(cancelling)}?`} onClose={() => setCancelling(null)}>
          <form onSubmit={confirmCancel} className="space-y-4">
            <p className="text-sm text-soft">The customer sees the reason. This cannot be undone.</p>
            {(cancelling.isPaid || cancelling.paidAmount > 0) && <p className="dx-alert-error text-sm">{cancelling.isPaid ? 'This order is paid.' : `${rupees(cancelling.paidAmount)} was paid for this order.`} Cancelling does not return the money.</p>}
            <div><label htmlFor="cancel-reason" className="dx-label">Reason</label>
              <textarea id="cancel-reason" data-autofocus required minLength={3} maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input" /></div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setCancelling(null)} className="dx-btn-ghost flex-1">Keep order</button>
              <button type="submit" disabled={Boolean(busyId) || reason.trim().length < 3} className="dx-btn-danger flex-1">Cancel order</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
  return {
    busy: Boolean(busyId), moveTo, setPriority, dialogs,
    chooseRider: (order) => setDelivery({ kind: 'rider', order }),
    reportFailed: (order) => setDelivery({ kind: 'failed', order }),
    cancel: (order) => { setCancelling(order); setReason(''); },
  };
};
