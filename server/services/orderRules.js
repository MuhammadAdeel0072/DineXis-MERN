// The rules of an order's life, without a database, so they are easy to test.

const ORDER_STATUSES = [
  'SCHEDULED', 'PENDING', 'RECEIVED', 'PREPARING', 'COOKED', 'PACKED', 'READY_FOR_DELIVERY',
  'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED', 'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED', 'DELIVERED', 'CANCELLED',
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
  PICKED_UP: ['ARRIVED', 'DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'],
  ARRIVED: ['DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'],
  DELIVERY_FAILED: ['CANCELLED'], // or a manager sends it again, see REASSIGN
  DELIVERED: [],
  CANCELLED: [],
};

// Only for a manager choosing a rider. Kept apart from NEXT, so that a repeated
// "ready" from the kitchen can never take an order away from its rider.
const REASSIGN = {
  ASSIGNED: ['READY_FOR_DELIVERY', 'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED'],
  READY_FOR_DELIVERY: ['ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED'],
};
const FAILURE_REASONS = {
  customer_unreachable: 'Customer could not be reached',
  wrong_address: 'Wrong address',
  customer_refused: 'Customer refused the order',
  customer_unable_to_pay: 'Customer could not pay',
  vehicle_problem: 'Problem with the vehicle',
  other: 'Other reason',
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
const canReassign = (order, to) => isDelivery(order) && Boolean(REASSIGN[to]?.includes(order.status));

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
  ORDER_STATUSES, RIDER_STATUSES, NOT_STARTED, FAILURE_REASONS, isDelivery, nextStatuses, canMove, canReassign, normalizeStatus, statusText,
};
