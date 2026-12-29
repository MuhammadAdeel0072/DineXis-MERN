import { statusLabel } from '../utils/statusLabel';

const KIND = {
  DELIVERED: 'success', COMPLETED: 'success', READY_FOR_DELIVERY: 'success',
  CANCELLED: 'error', DELIVERY_FAILED: 'error',
  PICKED_UP: 'brand', OUT_FOR_DELIVERY: 'brand', ARRIVED: 'brand', ACCEPTED: 'brand', ASSIGNED: 'brand', DISPATCHED: 'brand',
  PENDING: 'warning', RECEIVED: 'warning', PREPARING: 'warning', COOKED: 'warning', PACKED: 'warning',
};

/** How far an order is. */
const StatusBadge = ({ order }) => {
  const checking = order.status === 'PENDING' && order.paymentStatus === 'pending';
  return <span className={`dx-badge dx-badge-${KIND[order.status] || 'info'}`}><span className="sr-only">Status: </span>{checking ? 'Payment being checked' : statusLabel(order.status, order)}</span>;
};

export default StatusBadge;
