import { orderTypeLabel } from './orderType';

export const NEW = ['PENDING', 'RECEIVED', 'PLACED', 'CONFIRMED'];
export const DONE = ['READY_FOR_DELIVERY', 'READY', 'COOKED', 'PACKED'];

export const nameOf = (order) => `#${order.orderNumber || order._id.slice(-6).toUpperCase()}`;
export const statusOf = (order) => (order.status || '').toUpperCase();
export const isNew = (order) => NEW.includes(statusOf(order));
export const isCooking = (order) => statusOf(order) === 'PREPARING';
export const isDone = (order) => DONE.includes(statusOf(order));
export const isUrgent = (order) => ['urgent', 'vip'].includes(order.priority?.toLowerCase());
export const priorityText = (order) => ({ vip: 'VIP', urgent: 'Urgent' })[order.priority?.toLowerCase()];
export const sentAt = (order) => order.lastSentAt || order.createdAt; // a table's last round
export const limitOf = (order) => order.estimatedPrepTime || 20;
export const minutesSince = (time, now = Date.now()) => Math.max(0, Math.floor((now - new Date(time).getTime()) / 60000));

/** How long it waits: for the cook, or once cooked, for whoever collects it. */
export const waitOf = (order, now) => minutesSince(isDone(order) ? order.readyAt || order.updatedAt || sentAt(order) : sentAt(order), now);
export const isLate = (order, now) => !isDone(order) && waitOf(order, now) > limitOf(order);

/** late, soon, cook, new or ready: the colour and the word on a ticket. */
export const stateOf = (order, now) => {
  if (isDone(order)) return 'ready';
  if (isLate(order, now)) return 'late';
  if (waitOf(order, now) > limitOf(order) * 0.75) return 'soon';
  return isCooking(order) ? 'cook' : 'new';
};

export const placeOf = (order) => orderTypeLabel(order);
export const isDelivery = (order) => placeOf(order) === 'Delivery';
export const customerOf = (order) => [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ');
export const dishesText = (order) => (order.orderItems || []).map((item) => `${item.qty} × ${item.name}`).join(', ');
export const clock = (time) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
