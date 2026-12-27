const LABELS = {
  PENDING: 'New',
  RECEIVED: 'Accepted',
  READY_FOR_DELIVERY: 'Ready',
  DISPATCHED: 'Waiting for a rider',
  ASSIGNED: 'Rider assigned',
  ACCEPTED: 'Rider accepted',
  PICKED_UP: 'With the rider',
  ARRIVED: 'Rider has arrived',
  DELIVERY_FAILED: 'Not delivered',
};

// The same list as the server's orderRules.
export const FAILURE_REASONS = {
  customer_unreachable: 'Customer could not be reached',
  wrong_address: 'Wrong address',
  customer_refused: 'Customer refused the order',
  customer_unable_to_pay: 'Customer could not pay',
  vehicle_problem: 'Problem with the vehicle',
  other: 'Other reason',
};

export const statusLabel = (status) => LABELS[status]
  || String(status ?? 'unknown').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export const statusBadge = (status) => {
  if (status === 'DELIVERED') return 'dx-badge-success';
  if (['CANCELLED', 'DELIVERY_FAILED'].includes(status)) return 'dx-badge-error';
  if (['PREPARING', 'COOKED', 'PACKED'].includes(status)) return 'dx-badge-warning';
  if (['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY'].includes(status)) return 'dx-badge-info';
  return 'dx-badge-gold';
};

export const orderName = (order) => `#${order.orderNumber || String(order._id).slice(-6).toUpperCase()}`;

// Orders from before order types existed say "dine-in" but were deliveries.
export const orderType = (order) => {
  if (order.orderType === 'pickup') return 'Pickup';
  if (order.orderType === 'dine-in' && order.source === 'counter') return order.tableLabel ? `Dine-in, table ${order.tableLabel}` : 'Dine-in';
  return 'Delivery';
};

export const customerName = (order) => order.shippingAddress?.fullName
  || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ')
  || 'Guest';

export const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;

/** What is still to pay for an order. */
export const dueOf = (order) => (order.isPaid ? 0 : Math.round((order.totalPrice - (order.paidAmount || 0)) * 100) / 100);

/** Open the receipt PDF in a new tab, ready to print. `size`: '80mm' for a till roll. */
export const openReceipt = async (api, order, size) => {
  const tab = window.open('', '_blank'); // opened during the click, or browsers block it
  try {
    const { data } = await api.get(`/orders/${order._id}/receipt`, { responseType: 'blob', params: { size } });
    const url = URL.createObjectURL(data);
    if (tab) tab.location = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return Boolean(tab);
  } catch (error) {
    tab?.close();
    throw error;
  }
};

export const errorText = (error, fallback) => error.response?.data?.message || fallback;
