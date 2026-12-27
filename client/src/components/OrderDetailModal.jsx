import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { sendPaymentReference } from '../services/orderService';
import { X, Clock, MapPin, CreditCard, ShoppingBag } from 'lucide-react';
import { createPortal } from 'react-dom';
import { statusLabel } from '../utils/statusLabel';

const STATUS_BADGE = {
  DELIVERED: 'dx-badge dx-badge-success',
  COMPLETED: 'dx-badge dx-badge-success',
  CANCELLED: 'dx-badge dx-badge-error',
  DELIVERY_FAILED: 'dx-badge dx-badge-error',
  OUT_FOR_DELIVERY: 'dx-badge dx-badge-info',
  PICKED_UP: 'dx-badge dx-badge-info',
  DISPATCHED: 'dx-badge dx-badge-info',
  ARRIVED: 'dx-badge dx-badge-info',
  ASSIGNED: 'dx-badge dx-badge-info',
  ACCEPTED: 'dx-badge dx-badge-info',
  READY_FOR_DELIVERY: 'dx-badge dx-badge-warning',
  PACKED: 'dx-badge dx-badge-warning',
  PREPARING: 'dx-badge dx-badge-warning',
  COOKED: 'dx-badge dx-badge-warning',
  PENDING: 'dx-badge',
  RECEIVED: 'dx-badge',
};

const paymentText = (order) => {
  if (order.refundedAmount > 0) return order.refundedAmount >= (order.paidAmount ?? order.totalPrice) ? 'Refunded' : `Rs. ${order.refundedAmount} refunded`;
  if (order.isPaid) return 'Paid';
  if (order.paymentStatus === 'partly_paid') return `Rs. ${order.paidAmount} paid, the rest is not paid yet`;
  return { pending: 'We are checking your payment', rejected: 'Payment not found' }[order.paymentStatus] || 'Not paid yet';
};

/** After a transfer was not found, the customer can send the right reference. */
const PaymentRetry = ({ order }) => {
  const [reference, setReference] = useState('');
  const [state, setState] = useState('open');
  const submit = async (event) => {
    event.preventDefault();
    setState('saving');
    try {
      await sendPaymentReference(order._id, reference.trim());
      setState('sent');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not send the reference. Please try again.');
      setState('open');
    }
  };
  if (state === 'sent') return <p role="status" className="text-sm text-white mt-4">Thank you. We will check your payment again.</p>;
  return (
    <form onSubmit={submit} className="mt-4 space-y-2">
      <p role="alert" className="text-sm text-error dx-break">We could not find your payment{order.paymentNote ? `: ${order.paymentNote}` : '.'}</p>
      <label htmlFor="payment-reference" className="text-sm text-muted block">Enter the reference from your payment app</label>
      <div className="flex flex-wrap gap-2">
        <input id="payment-reference" className="dx-input flex-1 min-w-[10rem]" required minLength={4} maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        <button type="submit" disabled={state === 'saving'} className="dx-btn-primary">{state === 'saving' ? 'Sending…' : 'Send'}</button>
      </div>
    </form>
  );
};

const OrderDetailModal = ({ order, isOpen, onClose }) => {
  const closeRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !order) return null;

  const orderNumber = order.orderNumber || order._id?.slice(-6).toUpperCase() || '';
  const address = order.shippingAddress || {};
  const addressLine = [address.address || address.streetAddress, address.area, address.city]
    .filter(Boolean).join(', ');

  return createPortal(
    <div className="dx-modal-backdrop z-[100] bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-title"
        className="dx-card dx-modal-panel w-full max-w-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex justify-between items-center gap-4 bg-white/5">
          <h2 id="order-detail-title" className="text-xl font-bold text-white min-w-0 dx-break">
            Order details{' '}
            <span className="text-sm font-normal text-muted">#{orderNumber}</span>
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close order details"
            className="dx-touch shrink-0 flex items-center justify-center rounded-xl bg-white/5 hover:bg-gold text-white hover:text-charcoal border border-white/10"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-8">
          <div className="flex flex-wrap justify-between items-center gap-3 p-4 bg-white/[0.03] rounded-2xl border border-white/5">
            <div className="flex items-center gap-3">
              <Clock className="text-muted" size={18} aria-hidden="true" />
              <div>
                <p className="text-xs text-muted uppercase font-bold tracking-wider">Placed on</p>
                <p className="text-sm text-white font-bold">
                  {new Date(order.createdAt).toLocaleDateString()} at{' '}
                  {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
            <span className={STATUS_BADGE[order.status] || 'dx-badge'}>
              Status: {statusLabel(order.status, order)}
            </span>
          </div>

          <section aria-labelledby="order-items-heading" className="space-y-4">
            <h3 id="order-items-heading" className="text-sm font-bold uppercase tracking-wider text-gold flex items-center gap-2">
              <ShoppingBag size={16} aria-hidden="true" /> Food items
            </h3>
            {(order.orderItems || []).length === 0 ? (
              <p className="dx-help">No items were recorded for this order.</p>
            ) : (
              <ul className="space-y-3">
                {order.orderItems.map((item, idx) => (
                  <li key={idx} className="flex gap-4 items-center bg-white/[0.01] p-3 rounded-xl border border-white/5">
                    {item.image && (
                      <img src={item.image} alt="" className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-sm leading-tight dx-break">{item.name}</p>
                      {item.notes && <p className="text-gold text-xs mt-1 dx-break">Note: {item.notes}</p>}
                      <p className="text-muted text-xs mt-1">
                        Quantity: {item.qty} × Rs. {item.price}
                        {item.variantName ? ` · ${item.variantName}` : ''}
                      </p>
                      {(item.selectedOptions || []).length > 0 && (
                        <p className="text-muted text-xs mt-0.5">
                          {item.selectedOptions.map((o) => o.optionName).join(', ')}
                        </p>
                      )}
                    </div>
                    <p className="text-white font-bold text-sm shrink-0">Rs. {item.price * item.qty}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="order-delivery-heading" className="space-y-4">
            <h3 id="order-delivery-heading" className="text-sm font-bold uppercase tracking-wider text-muted flex items-center gap-2">
              <MapPin size={16} aria-hidden="true" /> {order.orderType === 'pickup' ? 'Pickup' : 'Delivery to'}
            </h3>
            <div className="p-4 bg-white/5 rounded-2xl border border-white/5">
              {address.fullName && <p className="text-white font-bold text-sm mb-1">{address.fullName}</p>}
              <p className="text-muted text-sm leading-relaxed dx-break">{order.orderType === 'pickup' ? 'Collect at the restaurant' : addressLine || 'Address not recorded'}</p>
              {address.phoneNumber && <p className="text-muted text-sm mt-1">Phone: {address.phoneNumber}</p>}
              {order.specialInstructions && <p className="text-muted text-sm mt-1 dx-break">Note: {order.specialInstructions}</p>}
              {order.status === 'CANCELLED' && order.cancelReason && <p className="text-error text-sm mt-1 dx-break">Cancelled: {order.cancelReason}</p>}
            </div>
          </section>
        </div>

        <div className="px-5 sm:px-6 py-5 border-t border-white/10 bg-white/[0.02] dx-safe-bottom">
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div>
              <p className="text-xs text-muted uppercase font-bold flex items-center gap-2">
                <CreditCard size={12} aria-hidden="true" /> Payment
              </p>
              <p className="text-sm text-white font-bold">
                {order.paymentMethod || (order.isPaid ? 'Paid online' : 'Cash on delivery')}
                {' · '}{paymentText(order)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gold uppercase font-bold mb-1">Total amount</p>
              <p className="text-2xl sm:text-3xl font-bold text-white tracking-tight dx-break">
                Rs. {order.totalPrice?.toFixed(0) ?? '—'}
              </p>
            </div>
          </div>
          {order.paymentStatus === 'rejected' && order.status !== 'CANCELLED' && <PaymentRetry key={order._id} order={order} />}
          <button type="button" onClick={onClose} className="dx-btn-ghost w-full mt-5">Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default OrderDetailModal;
