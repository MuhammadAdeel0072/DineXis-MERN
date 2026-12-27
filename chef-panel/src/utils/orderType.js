// Orders from before order types existed say "dine-in" but were deliveries.
export const orderTypeLabel = (order) => {
    if (order.orderType === 'pickup') return 'Pickup';
    if (order.orderType === 'dine-in' && order.source === 'counter') return order.tableLabel ? `Table ${order.tableLabel}` : 'Dine-in';
    return 'Delivery';
};
