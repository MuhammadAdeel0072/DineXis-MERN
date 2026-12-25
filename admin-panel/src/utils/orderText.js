const LABELS = {
  PENDING: 'New',
  RECEIVED: 'Accepted',
  READY_FOR_DELIVERY: 'Ready',
  DISPATCHED: 'Waiting for a rider',
  ASSIGNED: 'Rider assigned',
  ACCEPTED: 'Rider accepted',
  PICKED_UP: 'With the rider',
  ARRIVED: 'Rider has arrived',
};

export const statusLabel = (status) => LABELS[status]
  || String(status ?? 'unknown').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export const statusBadge = (status) => {
  if (status === 'DELIVERED') return 'dx-badge-success';
  if (status === 'CANCELLED') return 'dx-badge-error';
  if (['PREPARING', 'COOKED', 'PACKED'].includes(status)) return 'dx-badge-warning';
  if (['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY'].includes(status)) return 'dx-badge-info';
  return 'dx-badge-gold';
};

export const orderName = (order) => `#${order.orderNumber || String(order._id).slice(-6).toUpperCase()}`;

// Orders from before order types existed say "dine-in" but were deliveries.
export const orderType = (order) => {
  if (order.orderType === 'pickup') return 'Pickup';
  if (order.orderType === 'dine-in' && order.source === 'counter') return 'Dine-in';
  return 'Delivery';
};

export const customerName = (order) => order.shippingAddress?.fullName
  || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ')
  || 'Guest';

export const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;

export const errorText = (error, fallback) => error.response?.data?.message || fallback;
