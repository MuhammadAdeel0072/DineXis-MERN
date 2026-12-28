import { FAILURE_REASONS, orderType, customerName, dueOf, rupees, statusLabel } from '../utils/orderText';

const Row = ({ label, children }) => (
  <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
    <span className="text-muted">{label}</span>
    <span className="text-soft-white font-semibold text-right break-words min-w-0">{children}</span>
  </div>
);

/** Everything recorded about one order. */
const OrderDetails = ({ order, onPriority }) => (
  <div className="space-y-6">
    <section className="space-y-2">
      <Row label="Customer">{customerName(order)}</Row>
      {order.shippingAddress?.phoneNumber && <Row label="Phone">{order.shippingAddress.phoneNumber}</Row>}
      {order.receiptNumber && <Row label="Receipt">{order.receiptNumber}</Row>}
      <Row label="Type">{orderType(order)}</Row>
      {orderType(order) === 'Delivery' && <Row label="Address">{[order.shippingAddress?.address, order.shippingAddress?.landmark, order.shippingAddress?.area, order.shippingAddress?.city].filter(Boolean).join(', ') || 'Not recorded'}</Row>}
      {order.deliveryZoneName && <Row label="Delivery zone">{order.deliveryZoneName}</Row>}
      {order.riderName && <Row label="Rider">{order.riderName}</Row>}
      {(order.deliveryFailures || []).map((f) => (
        <Row key={f._id} label={`Not delivered, ${new Date(f.at).toLocaleString()}`}>{FAILURE_REASONS[f.reason]}{f.note ? `: ${f.note}` : ''}{f.riderName ? ` (${f.riderName})` : ''}</Row>
      ))}
      <Row label="Payment">{order.paymentMethod}{order.isPaid ? ' · paid' : { partly_paid: ` · ${rupees(order.paidAmount)} paid, ${rupees(dueOf(order))} to pay`, pending: order.paidAmount > 0 ? ` · ${rupees(order.paidAmount)} paid, the rest waiting to be checked` : ' · waiting to be checked', rejected: ' · transfer not found' }[order.paymentStatus] || ' · not paid'}</Row>
      {order.refundedAmount > 0 && <Row label="Refunded">{rupees(order.refundedAmount)}</Row>}
      {order.paymentReference && <Row label="Payment reference">{order.paymentReference}</Row>}
      {onPriority && !['DELIVERED', 'CANCELLED'].includes(order.status) && (
        <label className="flex items-center justify-between gap-4 text-sm text-muted">Kitchen priority
          <select value={order.priority?.toLowerCase() || 'normal'} onChange={(e) => onPriority(e.target.value)} className="dx-input !w-auto">
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
            <option value="vip">VIP</option>
          </select>
        </label>
      )}
      {order.cancelReason && <Row label="Cancelled because">{order.cancelReason}</Row>}
    </section>

    {order.specialInstructions && (
      <p className="dx-alert-error !block text-sm"><strong>Customer note:</strong> {order.specialInstructions}</p>
    )}

    <section>
      <h3 className="dx-label">Items</h3>
      <ul className="divide-y divide-white/5">
        {(order.orderItems || []).map((item) => (
          <li key={item._id} className="py-3 flex justify-between gap-4 text-sm">
            <div className="min-w-0">
              <p className="text-soft-white font-semibold break-words">{item.qty} × {item.name}{item.variantName ? ` (${item.variantName})` : ''}</p>
              {item.selectedOptions?.length > 0 && <p className="text-muted">{item.selectedOptions.map((o) => o.optionName).join(', ')}</p>}
              {item.notes && <p className="text-gold break-words">Note: {item.notes}</p>}
            </div>
            <span className="text-soft-white shrink-0">{rupees(item.price * item.qty)}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-2 pt-3 border-t border-white/10">
        <Row label="Items">{rupees(order.itemsPrice)}</Row>
        {order.discount > 0 && <Row label={order.reward?.name ? `Reward, ${order.reward.name}` : 'Reward'}>−{rupees(order.discount)}</Row>}
        <Row label="Tax">{rupees(order.taxPrice)}</Row>
        <Row label="Delivery">{rupees(order.shippingPrice)}</Row>
        <Row label="Total">{rupees(order.totalPrice)}</Row>
      </div>
    </section>

    <section>
      <h3 className="dx-label">History</h3>
      <ol className="space-y-2">
        {(order.statusHistory || []).map((step, i) => (
          <li key={i} className="flex flex-wrap justify-between gap-x-4 text-sm">
            <span className="text-soft-white">
              {statusLabel(step.status)}
              {step.role && <span className="text-muted"> by {step.role === 'customer' ? 'the customer' : step.role}</span>}
              {step.reason && <span className="text-muted">: {step.reason}</span>}
            </span>
            <time className="text-muted">{new Date(step.timestamp).toLocaleString()}</time>
          </li>
        ))}
      </ol>
    </section>
  </div>
);

export default OrderDetails;
