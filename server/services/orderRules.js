// The rules of an order's life, without a database, so they are easy to test.

const ORDER_STATUSES = [
  'SCHEDULED', 'PENDING', 'RECEIVED', 'PREPARING', 'COOKED', 'PACKED', 'READY_FOR_DELIVERY',
  'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY',
  'DELIVERED', 'CANCELLED',
];

// SCHEDULED comes from meal plans; COOKED and PACKED only exist on old orders.
const NEXT = {
  SCHEDULED: ['RECEIVED', 'CANCELLED'],
  PENDING: ['RECEIVED', 'PREPARING', 'CANCELLED'],
  RECEIVED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DELIVERY', 'CANCELLED'],
  COOKED: ['PACKED', 'READY_FOR_DELIVERY', 'CANCELLED'],
  PACKED: ['READY_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_DELIVERY: ['DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  DISPATCHED: ['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  ASSIGNED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['ARRIVED', 'DELIVERED', 'CANCELLED'],
  ARRIVED: ['DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

const RIDER_STATUSES = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'];
const NOT_STARTED = ['SCHEDULED', 'PENDING', 'RECEIVED'];

// Every order placed before order types existed was stored as "dine-in",
// though all of them were deliveries. Counter orders carry a source.
const isDelivery = (order) => order.orderType === 'delivery'
  || (order.orderType !== 'pickup' && order.source !== 'counter');

const nextStatuses = (order) => (NEXT[order.status] || []).filter((to) => {
  if (!isDelivery(order)) return !['DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY'].includes(to);
  // A delivery is handed over by someone who took it out.
  return !(to === 'DELIVERED' && ['READY_FOR_DELIVERY', 'DISPATCHED'].includes(order.status));
});

const canMove = (order, to) => nextStatuses(order).includes(to);

// Names the admin panel and older clients send.
const STATUS_ALIASES = {
  placed: 'PENDING', confirmed: 'RECEIVED', preparing: 'PREPARING', ready: 'READY_FOR_DELIVERY',
  'out-for-delivery': 'OUT_FOR_DELIVERY', delivered: 'DELIVERED', cancelled: 'CANCELLED', canceled: 'CANCELLED',
};
const normalizeStatus = (status) => {
  if (typeof status !== 'string') return null;
  const text = status.trim();
  const upper = text.toUpperCase();
  return STATUS_ALIASES[text.toLowerCase()] || (ORDER_STATUSES.includes(upper) ? upper : null);
};

const statusText = (status) => String(status).replace(/_/g, ' ').toLowerCase();

module.exports = {
  ORDER_STATUSES, RIDER_STATUSES, NOT_STARTED, isDelivery, nextStatuses, canMove, normalizeStatus, statusText,
};
