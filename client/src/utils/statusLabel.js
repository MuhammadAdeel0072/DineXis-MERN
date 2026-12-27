const LABELS = {
  PENDING: 'Waiting for the restaurant',
  READY_FOR_DELIVERY: 'Ready',
  DISPATCHED: 'Waiting for a rider', // cooked and offered to riders, not on its way
  ASSIGNED: 'Rider assigned',
  ACCEPTED: 'Rider is coming to collect it',
  PICKED_UP: 'Out for delivery',
  ARRIVED: 'Rider has arrived',
  DELIVERY_FAILED: 'Could not be delivered',
};

/** Human-readable order status, e.g. OUT_FOR_DELIVERY -> "Out for delivery". */
export const statusLabel = (status, order) => {
  if (!status) return 'Unknown';
  if (order?.orderType === 'pickup') {
    if (status === 'READY_FOR_DELIVERY') return 'Ready to collect';
    if (status === 'DELIVERED') return 'Collected';
  }
  return LABELS[status]
    || status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
};
