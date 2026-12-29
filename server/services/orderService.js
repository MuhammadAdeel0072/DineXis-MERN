// The only place that creates an order or changes its status.
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const { emitEvent } = require('./socketService');
const { runInTransaction, runInTurn } = require('./transaction');
const { nextNumber } = require('./numberService');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { assertPaidBefore, awaitsOnline } = require('./paymentRules');
const { takeStock, releaseStock, announceStock } = require('./inventoryService');
const { noteStatus, sendNotices } = require('./notificationService');
const { awardPoints, returnReward } = require('./LoyaltyService');
const { isDelivery, canMove, canReassign, statusText, NOT_STARTED } = require('./orderRules');

const sameId = (a, b) => Boolean(a && b) && String(a) === String(b);
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const productsOf = (order) => order.orderItems.map((item) => item.product).filter(Boolean);
const isDuplicateOf = (error, field) => error.code === 11000 && Boolean(error.keyPattern?.[field]);

/**
 * Save a new order. `fields` are already validated and priced. Sending the
 * same `requestId` again (a double tap, or a retry after a lost reply) returns
 * the first order instead of creating another. `within(order)` makes further
 * changes in the same transaction, such as recording a payment.
 */
const orderNumberOf = async () => `DX-${String(await nextNumber('order')).padStart(6, '0')}`;

/** Run `work(orderNumber)` in a transaction, with a number nobody has yet. */
const withOrderNumber = async (work) => {
  for (;;) {
    const orderNumber = await orderNumberOf(); // outside, so orders do not wait for each other
    try {
      return await runInTransaction(() => work(orderNumber));
    } catch (error) {
      if (!isDuplicateOf(error, 'orderNumber')) throw error; // old orders have random numbers
    }
  }
};

const requestKeyOf = (actor, requestId) => (cleanText(requestId, 100) ? `${actor._id}:${cleanText(requestId, 100)}` : undefined);
/** The order this request already made, if it did. */
const findRepeated = (actor, requestId) => {
  const requestKey = requestKeyOf(actor, requestId);
  return requestKey ? Order.findOne({ requestKey }) : null;
};

const createOrder = async (fields, { actor, requestId, within } = {}) => {
  const requestKey = requestKeyOf(actor, requestId);
  const existing = () => findRepeated(actor, requestId);

  const first = await existing();
  if (first) return { order: first, created: false };

  for (;;) {
    // Outside the transaction, so simultaneous customers do not wait in line.
    const orderNumber = await orderNumberOf();
    try {
      const order = await runInTurn(async () => {
        const draft = new Order({
          ...fields,
          orderNumber,
          requestKey,
          statusHistory: [{ status: fields.status, timestamp: new Date(), by: actor._id, role: actor.role }],
        });
        await draft.save();
        await takeStock(draft, { actor, batch: 'round-1' });
        await within?.(draft);
        if (draft.isModified()) await draft.save();
        if (!awaitsOnline(draft)) await noteStatus(draft, draft.status);
        return draft;
      });
      announceStock(productsOf(order));
      await afterwards(sendNotices(order));
      return { order, created: true };
    } catch (error) {
      // The same checkout arrived twice at once and the other one was first.
      const other = await existing();
      if (other) return { order: other, created: false };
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
  // A planned meal takes its stock when it goes to the kitchen. It was
  // promised earlier, so a shortage is recorded rather than refused.
  RECEIVED: async (order, now, { actor, from }) => {
    if (from === 'SCHEDULED') await takeStock(order, { actor, allowShort: true });
  },
  PREPARING: (order, now, { actor, oneItem }) => {
    order.preparationStartTime ||= now;
    if (actor?.role === 'chef') order.chef = actor._id;
    if (!oneItem) setItems(order, ['pending'], 'preparing');
  },
  READY_FOR_DELIVERY: (order, now, { from }) => {
    if (['ASSIGNED', 'ACCEPTED', 'DELIVERY_FAILED'].includes(from)) return; // back from a rider, cooked earlier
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
  DELIVERED: async (order, now) => {
    order.deliveredAt = now;
    await awardPoints(order);
    // The guests who had booked have left, once their last bill is finished.
    if (order.reservation && !await Order.exists({ reservation: order.reservation, _id: { $ne: order._id }, status: { $nin: ['DELIVERED', 'CANCELLED'] } })) {
      await Reservation.updateOne({ _id: order.reservation, status: 'Seated' }, { $set: { status: 'Completed' }, $push: { history: { status: 'Completed', at: now, note: 'The bill was finished' } } });
    }
  },
  CANCELLED: async (order, now, { actor, reason, from }) => {
    order.cancelledAt = now;
    order.cancelledBy = actor?._id;
    order.cancelReason = reason || 'No reason given';
    await returnReward(order);
    await releaseStock(order, { actor, cooked: !NOT_STARTED.includes(from), reason: order.cancelReason });
    if (actor && actor.role !== 'customer') {
      await recordAudit(actor, 'order.cancelled', `Cancelled order ${order.orderNumber}: ${order.cancelReason}`, {
        entity: 'order', entityId: order._id, details: { from, total: order.totalPrice },
      });
    }
  },
};

/**
 * Move a loaded order one step. Call inside a transaction, then save.
 * `oneItem`: cooking starts with a single dish, so leave the others alone.
 * `reassign`: a manager is changing the rider.
 */
const moveOrder = async (order, to, { actor, reason, oneItem, reassign } = {}) => {
  if (!(reassign ? canReassign(order, to) : canMove(order, to))) {
    throw httpError(409, `An order that is ${statusText(order.status)} cannot be changed to ${statusText(to)}`);
  }
  assertPaidBefore(order, to);
  const now = new Date();
  const from = order.status;
  order.status = to;
  order.statusHistory.push({
    status: to, timestamp: now, by: actor?._id, role: actor?.role, ...(reason && { reason }),
  });
  await ON_ENTER[to]?.(order, now, { actor, reason, oneItem, from });
  await noteStatus(order, to);
};

/**
 * A table orders in rounds. After dishes were added or taken off, bring the
 * bill's status in step: back to the kitchen for new ones, or ready when no
 * dish is left to cook.
 */
const fitStatusToItems = async (order, actor) => {
  const cooked = order.orderItems.every((item) => ['ready', 'served'].includes(item.status));
  if (!cooked && order.status === 'READY_FOR_DELIVERY') {
    order.status = 'PREPARING';
    order.preparationStartTime = new Date(); // the time to cook is that of the last round
    order.readyAt = undefined;
    order.statusHistory.push({ status: 'PREPARING', timestamp: new Date(), by: actor?._id, role: actor?.role, reason: 'More dishes' });
  }
  if (['PENDING', 'RECEIVED'].includes(order.status) && order.orderItems.some((item) => item.status !== 'pending')) {
    await moveOrder(order, 'PREPARING', { actor, oneItem: true });
  }
  if (cooked && order.status === 'PREPARING') await moveOrder(order, 'READY_FOR_DELIVERY', { actor });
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
  if (changed) {
    await announceStatus(order);
    if (['CANCELLED', 'RECEIVED'].includes(to)) announceStock(productsOf(order));
  }
  return { order, changed };
};

/** A new order, for the kitchen's alert and every staff screen. */
const announceNewOrder = (order) => {
  emitEvent('kitchen', 'NEW_ORDER', order);
  emitEvent(null, 'newOrder', order);
};

const STATUS_EVENTS = {
  READY_FOR_DELIVERY: 'orderDispatchReady', DISPATCHED: 'orderDispatchReady',
  ASSIGNED: 'riderAssigned', PICKED_UP: 'orderOutForDelivery', OUT_FOR_DELIVERY: 'orderOutForDelivery',
  DELIVERED: 'orderDelivered',
};

// What staff write about an order, and who did what, stays with the staff.
const STAFF_ONLY = ['deliveryFailures', 'chefFeedback', 'requestKey', 'chef', 'rider', 'cancelledBy', 'routeGroupId', 'sequenceNumber', 'deliveryClusterId', 'rounds', 'mergedInto', 'codCollected', 'stockOnItems', 'riderLocation', '__v'];
const forCustomer = (order) => {
  const rest = { ...(typeof order.toObject === 'function' ? order.toObject() : order) };
  for (const key of STAFF_ONLY) delete rest[key];
  if (['DELIVERED', 'CANCELLED'].includes(rest.status)) delete rest.riderPhone;
  rest.statusHistory = rest.statusHistory?.map(({ status, timestamp }) => ({ status, timestamp }));
  rest.orderItems = rest.orderItems?.map(({ ingredientUse, stockTaken, ...item }) => item);
  return rest;
};

// A serverless host stops when the reply is out, so there we wait for the
// emails. Elsewhere they are sent while the reply is on its way.
const afterwards = (sending) => (process.env.VERCEL ? sending : undefined);

/** Tell every screen that shows this order. Call after the change is saved. */
const announceUpdate = (order) => {
  emitEvent(null, 'orderUpdate', order);
  if (order.user) emitEvent(String(order.user._id || order.user), 'orderUpdate', forCustomer(order));
  return afterwards(sendNotices(order));
};
const announceStatus = (order) => {
  const sending = announceUpdate(order);
  const event = STATUS_EVENTS[order.status];
  if (event && (isDelivery(order) || order.status === 'DELIVERED')) emitEvent(null, event, order);
  if (order.user) {
    const room = String(order.user._id || order.user);
    if (event) emitEvent(room, event, forCustomer(order));
    emitEvent(room, 'orderStatusUpdated', {
      orderId: order._id,
      status: order.status,
      orderNumber: order.orderNumber,
      estimatedDeliveryTime: order.estimatedDeliveryTime,
    });
  }
  // Sent to every visitor, so it says only that something changed.
  emitEvent(null, 'adminAction', { type: 'orderStatusUpdated' });
  return sending;
};

module.exports = {
  createOrder, findRepeated, forCustomer, withOrderNumber, fitStatusToItems, changeOrder, moveOrder, transitionOrder, announceNewOrder, announceUpdate, announceStatus, sameId, cleanText,
};
