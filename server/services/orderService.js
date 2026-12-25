// The only place that creates an order or changes its status.
const Order = require('../models/Order');
const { emitEvent } = require('./socketService');
const { runInTransaction } = require('./transaction');
const { nextNumber } = require('./numberService');
const { httpError } = require('./httpError');
const { isDelivery, canMove, statusText } = require('./orderRules');

const sameId = (a, b) => Boolean(a && b) && String(a) === String(b);
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const isDuplicateOf = (error, field) => error.code === 11000 && Boolean(error.keyPattern?.[field]);

/**
 * Save a new order. `fields` are already validated and priced. Sending the
 * same `requestId` again (a double tap, or a retry after a lost reply) returns
 * the first order instead of creating another.
 */
const createOrder = async (fields, { actor, requestId } = {}) => {
  const requestKey = cleanText(requestId, 100) ? `${actor._id}:${cleanText(requestId, 100)}` : undefined;
  const existing = () => (requestKey ? Order.findOne({ requestKey }) : null);

  const first = await existing();
  if (first) return { order: first, created: false };

  for (;;) {
    // Outside the transaction, so simultaneous customers do not wait in line.
    const orderNumber = `DX-${String(await nextNumber('order')).padStart(6, '0')}`;
    try {
      const order = await runInTransaction(async () => {
        const draft = new Order({
          ...fields,
          orderNumber,
          requestKey,
          statusHistory: [{ status: fields.status, timestamp: new Date(), by: actor._id, role: actor.role }],
        });
        await draft.save();
        return draft;
      });
      return { order, created: true };
    } catch (error) {
      if (isDuplicateOf(error, 'requestKey')) return { order: await existing(), created: false };
      // Old orders have random numbers in the same format: skip those in use.
      if (!isDuplicateOf(error, 'orderNumber')) throw error;
    }
  }
};

const setItems = (order, from, to) => {
  for (const item of order.orderItems) if (from.includes(item.status)) item.status = to;
};

// What each status records. Times are kept from the first time it happened.
const ON_ENTER = {
  PREPARING: (order, now, { actor, oneItem }) => {
    order.preparationStartTime ||= now;
    if (actor?.role === 'chef') order.chef = actor._id;
    if (!oneItem) setItems(order, ['pending'], 'preparing');
  },
  READY_FOR_DELIVERY: (order, now) => {
    order.preparationEndTime = now;
    order.readyAt = now;
    order.dispatchReadyAt = now;
    setItems(order, ['pending', 'preparing', 'cooking'], 'ready');
  },
  DISPATCHED: (order, now) => { order.dispatchReadyAt = now; },
  ASSIGNED: (order, now) => { order.assignedAt = now; },
  ACCEPTED: (order, now) => { order.acceptedAt = now; },
  PICKED_UP: (order, now) => { order.pickedUpAt = now; order.deliveryStartTime = now; },
  OUT_FOR_DELIVERY: (order, now) => { order.deliveryStartTime = now; },
  ARRIVED: (order, now) => { order.arrivedAt = now; },
  DELIVERED: (order, now) => { order.deliveredAt = now; },
  CANCELLED: (order, now, { actor, reason }) => {
    order.cancelledAt = now;
    order.cancelledBy = actor?._id;
    order.cancelReason = reason || 'No reason given';
  },
};

/**
 * Move a loaded order one step. Call inside a transaction, then save.
 * `oneItem`: cooking starts with a single dish, so leave the others alone.
 */
const moveOrder = async (order, to, { actor, reason, oneItem } = {}) => {
  if (!canMove(order, to)) {
    throw httpError(409, `An order that is ${statusText(order.status)} cannot be changed to ${statusText(to)}`);
  }
  const now = new Date();
  order.status = to;
  order.statusHistory.push({
    status: to, timestamp: now, by: actor?._id, role: actor?.role, ...(reason && { reason }),
  });
  ON_ENTER[to]?.(order, now, { actor, reason, oneItem });
};

/**
 * Load an order, change it with `work` and save it, all in one transaction, so
 * two people acting at once cannot undo each other. `work` may run again.
 */
const changeOrder = (orderId, work) => runInTransaction(async () => {
  const order = await Order.findById(orderId);
  if (!order) throw httpError(404, 'Order not found');
  const result = await work(order);
  if (order.isModified()) await order.save();
  return { order, ...result };
});

/**
 * Change an order's status. Repeating a finished step changes nothing.
 *   guard(order): throw to refuse, for example when it is not their order.
 *   prepare(order): extra changes saved with the new status.
 *   via: steps to pass through on the way, when they were skipped.
 */
const transitionOrder = async (orderId, to, { actor, reason, guard, prepare, via = [] } = {}) => {
  const { order, changed } = await changeOrder(orderId, async (loaded) => {
    await guard?.(loaded);
    if (loaded.status === to) return { changed: false };
    for (const step of via) if (canMove(loaded, step) && !canMove(loaded, to)) await moveOrder(loaded, step, { actor });
    await prepare?.(loaded);
    await moveOrder(loaded, to, { actor, reason });
    return { changed: true };
  });
  if (changed) announceStatus(order);
  return { order, changed };
};

const STATUS_EVENTS = {
  READY_FOR_DELIVERY: 'orderDispatchReady', DISPATCHED: 'orderDispatchReady',
  ASSIGNED: 'riderAssigned', PICKED_UP: 'orderOutForDelivery', OUT_FOR_DELIVERY: 'orderOutForDelivery',
  DELIVERED: 'orderDelivered',
};

/** Tell every screen that shows this order. Call after the change is saved. */
const announceUpdate = (order) => {
  for (const room of ['kitchen', 'admin', 'rider']) emitEvent(room, 'orderUpdate', order);
  if (order.user) emitEvent(String(order.user._id || order.user), 'orderUpdate', order);
};
const announceStatus = (order) => {
  announceUpdate(order);
  const event = STATUS_EVENTS[order.status];
  if (event && (isDelivery(order) || order.status === 'DELIVERED')) emitEvent(null, event, order);
  if (order.user) {
    const room = String(order.user._id || order.user);
    if (event) emitEvent(room, event, order);
    emitEvent(room, 'orderStatusUpdated', {
      orderId: order._id,
      status: order.status,
      orderNumber: order.orderNumber,
      estimatedDeliveryTime: order.estimatedDeliveryTime,
    });
  }
  // Sent to every visitor, so it says only that something changed.
  emitEvent(null, 'adminAction', { type: 'orderStatusUpdated' });
};

module.exports = {
  createOrder, changeOrder, moveOrder, transitionOrder, announceUpdate, announceStatus, sameId, cleanText,
};
