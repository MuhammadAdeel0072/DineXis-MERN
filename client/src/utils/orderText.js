/** "Half · Extra butter · No coriander" */
export const itemText = (item) => [item.variantName || item.selectedVariant?.name, ...(item.selectedOptions || []).map((o) => o.optionName), item.notes].filter(Boolean).join(' · ');
export const itemNames = (items = []) => items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ');
export const numberOf = (order) => `#${order.orderNumber || String(order._id || order.orderId).slice(-8).toUpperCase()}`;
