/** Human-readable order status, e.g. OUT_FOR_DELIVERY -> "Out for delivery". */
export const statusLabel = (status) =>
  status
    ? status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
    : 'Unknown';
