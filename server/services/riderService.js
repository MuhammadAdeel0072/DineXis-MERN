// Who delivers an order, what went wrong on the way, and the cash riders hold.
const mongoose = require('mongoose');
const User = require('../models/User');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const RiderSettlement = require('../models/RiderSettlement');
const { resolveAccess } = require('./accountAccess');
const { recordAudit } = require('./auditService');
const { useOwnShift } = require('./shiftService');
const { runInTransaction } = require('./transaction');
const { changeOrder, moveOrder, transitionOrder, announceStatus, sameId, cleanText } = require('./orderService');
const { RIDER_STATUSES, FAILURE_REASONS } = require('./orderRules');
const { httpError } = require('./httpError');
const { currentBranch, sameBranch } = require('./branchScope');
const { round } = require('./money');

const fullName = (user) => `${user.firstName || ''} ${user.lastName || ''}`.trim();

/** Put this person's name on the order, or take the last one off. */
const setRider = (order, rider) => {
  order.rider = rider?._id;
  order.riderName = rider ? fullName(rider) : undefined;
  order.riderPhone = rider ? rider.phoneNumber || rider.phone || '' : undefined;
};

/** When an order is finished its rider keeps the area, not the address or phone. */
const addressForRider = (order) => (['DELIVERED', 'CANCELLED'].includes(order.status)
  ? { area: order.shippingAddress?.area } : order.shippingAddress);

const findWorkingRider = async (riderId, branch) => {
  const rider = mongoose.isValidObjectId(riderId) && await User.findById(riderId);
  if (!rider || rider.role !== 'rider') throw httpError(400, 'Choose a rider');
  const access = await resolveAccess(rider);
  if (!access.allowed || access.onLeave) throw httpError(409, `${fullName(rider)} is not working at the moment`);
  if (!sameBranch(access.branch, branch)) throw httpError(409, `${fullName(rider)} works at another branch`);
  return rider;
};

/** Give an order to a rider, move it to another one, or (null) take it back. */
const assignRider = async (orderId, riderId, { actor, reason }) => {
  const { order, changed } = await changeOrder(orderId, async (loaded) => {
    const rider = riderId === null ? null : await findWorkingRider(riderId, loaded.branch);
    if (rider && sameId(loaded.rider, rider._id) && RIDER_STATUSES.includes(loaded.status)) return { changed: false };
    if (!rider && !loaded.rider && ['READY_FOR_DELIVERY', 'DISPATCHED'].includes(loaded.status)) return { changed: false };
    const before = loaded.riderName;
    await moveOrder(loaded, rider ? 'ASSIGNED' : 'READY_FOR_DELIVERY', { actor, reason, reassign: true });
    setRider(loaded, rider);
    // These belonged to the previous rider's trip.
    for (const field of ['acceptedAt', 'pickedUpAt', 'arrivedAt', 'deliveryStartTime', 'routeGroupId', 'riderLocation']) loaded.set(field, undefined);
    if (!rider) loaded.assignedAt = undefined;
    loaded.sequenceNumber = 0;
    await recordAudit(actor, 'rider.assigned', rider
      ? `Order #${loaded.orderNumber} given to ${fullName(rider)}${before ? `, before that ${before}` : ''}`
      : `Order #${loaded.orderNumber} taken back${before ? ` from ${before}` : ''}`, {
      entity: 'order', entityId: loaded._id, details: { reason: reason || undefined },
    });
    return { changed: true };
  });
  if (changed) announceStatus(order);
  return order;
};

/** The food left but did not reach the customer. A manager decides what next. */
const failDelivery = async (orderId, body, { actor, guard }) => {
  const reason = typeof body.reason === 'string' && Object.hasOwn(FAILURE_REASONS, body.reason) ? body.reason : null;
  const note = cleanText(body.note, 300);
  if (!reason) throw httpError(400, 'Choose why the delivery failed');
  if (reason === 'other' && note.length < 3) throw httpError(400, 'Please describe what happened');
  const { order } = await transitionOrder(orderId, 'DELIVERY_FAILED', {
    actor,
    reason: FAILURE_REASONS[reason],
    guard,
    prepare: (loaded) => {
      if (loaded.codCollected) throw httpError(409, 'The customer has already paid cash for this order. Mark it delivered.');
      loaded.deliveryFailures.push({
        reason, note: note || undefined, rider: loaded.rider, riderName: loaded.riderName, at: new Date(), by: actor._id,
      });
    },
  });
  return order;
};

// Cash a rider took that has not reached a drawer. A refund is paid from a
// drawer, so it does not reduce what the rider holds.
const HELD = { method: 'cash', paidAt: { $exists: true }, shift: null, settlement: null };

const cashHeldBy = async (riderId) => {
  const payments = await Payment.find({ ...HELD, collectedBy: riderId }).sort({ paidAt: 1 })
    .populate('order', 'orderNumber').select('order amount paidAt').lean();
  return { payments, cashInHand: round(payments.reduce((sum, p) => sum + p.amount, 0)) };
};

/** Every rider, and anyone else who still holds delivery cash. */
const listRiders = async () => {
  const held = await Payment.aggregate([
    { $match: { ...HELD, collectedBy: { $exists: true } } },
    { $group: { _id: '$collectedBy', amount: { $sum: '$amount' }, since: { $min: '$paidAt' } } },
  ]);
  const active = await Order.aggregate([
    { $match: { status: { $in: RIDER_STATUSES }, rider: { $exists: true } } },
    { $group: { _id: '$rider', count: { $sum: 1 } } },
  ]);
  const heldBy = new Map(held.map((h) => [String(h._id), h]));
  const activeOf = new Map(active.map((a) => [String(a._id), a.count]));
  // An owner may take cash without a drawer; that is not a rider's debt.
  const users = await User.find({ $or: [{ role: 'rider' }, { _id: { $in: held.map((h) => h._id) }, role: { $ne: 'admin' } }] })
    .select('firstName lastName email phoneNumber role isActive isOnboarded').sort({ firstName: 1 }).lean();
  const riders = [];
  for (const user of users) {
    const access = await resolveAccess(user);
    const cash = heldBy.get(String(user._id));
    if (!access.allowed && !cash) continue;
    if (!cash && currentBranch() !== undefined && !sameBranch(access.branch, currentBranch())) continue;
    riders.push({
      _id: user._id,
      name: fullName(user) || user.email,
      phone: user.phoneNumber,
      available: user.role === 'rider' && access.allowed && !access.onLeave,
      activeOrders: activeOf.get(String(user._id)) || 0,
      cashInHand: round(cash?.amount || 0),
      cashSince: cash?.since,
    });
  }
  return riders;
};

/**
 * Take over a rider's cash. `expectedCash` is what the screen showed: if a
 * delivery was finished since, the count was made for another amount.
 */
const settleRider = (riderId, { actor, expectedCash, receivedCash, reason }) => runInTransaction(async () => {
  if (sameId(riderId, actor._id)) throw httpError(403, 'Someone else must receive your own cash');
  const shift = await useOwnShift(actor);
  const { payments, cashInHand } = await cashHeldBy(riderId);
  if (!payments.length) throw httpError(409, 'This rider has no cash to hand in');
  if (cashInHand !== expectedCash) throw httpError(409, `This rider now holds Rs ${cashInHand}. Please check again.`);
  const difference = round(receivedCash - cashInHand);
  if (difference !== 0 && reason.length < 3) throw httpError(400, 'Please give a reason for the difference');
  const rider = await User.findById(riderId).select('firstName lastName').lean();
  const [settlement] = await RiderSettlement.create([{
    branch: shift.branch, rider: riderId, receivedBy: actor._id, shift: shift._id, payments: payments.length,
    expectedCash: cashInHand, receivedCash, difference,
    reason: difference === 0 ? undefined : reason, status: difference === 0 ? 'done' : 'review',
  }]);
  await Payment.updateMany({ _id: { $in: payments.map((p) => p._id) } }, { $set: { settlement: settlement._id } });
  await recordAudit(actor, 'rider.settled', `Received Rs ${receivedCash} of Rs ${cashInHand} from ${rider ? fullName(rider) : 'a rider'}`, {
    entity: 'settlement', entityId: settlement._id, details: { difference, reason: settlement.reason },
  });
  return settlement;
});

const approveSettlement = (id, { actor, note }) => runInTransaction(async () => {
  const settlement = mongoose.isValidObjectId(id) && await RiderSettlement.findById(id);
  if (!settlement) throw httpError(404, 'Settlement not found');
  if (sameId(settlement.receivedBy, actor._id) || sameId(settlement.rider, actor._id)) {
    throw httpError(403, 'Someone else must approve this cash difference');
  }
  if (settlement.status !== 'review') throw httpError(409, 'This settlement does not need approval');
  Object.assign(settlement, { status: 'done', approvedBy: actor._id, approvedAt: new Date(), approvalNote: note || undefined });
  await settlement.save();
  await recordAudit(actor, 'rider.approved', `Approved a rider cash difference of Rs ${settlement.difference}: ${settlement.reason}`, {
    entity: 'settlement', entityId: settlement._id, details: { note: note || undefined },
  });
  return settlement;
});

module.exports = {
  HELD, setRider, addressForRider, assignRider, failDelivery, cashHeldBy, listRiders, settleRider, approveSettlement,
};
