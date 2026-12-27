// When an order may arrive. Only what recent orders really took is used: with
// too few of them there is no estimate, rather than a guess.
const Order = require('../models/Order');
const { emitEvent } = require('./socketService');
const { isDelivery } = require('./orderRules');

const ENOUGH = 5;
const LAST = 30;
const RECENT = 30 * 24 * 60 * 60 * 1000;

const at = (sorted, part) => sorted[Math.round((sorted.length - 1) * part)];

/** The middle half of how long orders of this kind took lately, in milliseconds. */
const recentTimes = async (order) => {
  const delivery = isDelivery(order);
  const ended = delivery ? 'deliveredAt' : 'readyAt';
  const done = await Order.find({
    _id: { $ne: order._id }, status: 'DELIVERED', orderType: order.orderType, source: { $ne: 'counter' }, isSubscriptionOrder: { $ne: true },
    [ended]: { $exists: true }, createdAt: { $gte: new Date(Date.now() - RECENT) },
  }).sort({ createdAt: -1 }).limit(LAST).select(`createdAt ${ended}`).lean();
  const times = done.map((o) => o[ended] - o.createdAt).filter((time) => time > 0).sort((a, b) => a - b);
  return times.length < ENOUGH ? null : { from: at(times, 0.25), to: at(times, 0.75) };
};

/** Once for each order, when it is placed. */
const calculateETA = async (orderId) => {
  try {
    const order = await Order.findById(orderId).lean();
    if (!order || order.estimatedDeliveryTime || order.isSubscriptionOrder) return null;
    const times = await recentTimes(order);
    if (!times) return null;
    const start = order.createdAt.getTime();
    const estimate = { estimatedFrom: new Date(start + times.from), estimatedDeliveryTime: new Date(start + times.to) };
    // Only these fields, so a status change at the same moment is not undone.
    await Order.updateOne({ _id: orderId }, { $set: estimate });
    if (order.user) emitEvent(String(order.user), 'etaUpdated', { orderId: order._id, ...estimate });
    return estimate;
  } catch (error) {
    console.error('Error calculating ETA:', error);
    return null;
  }
};

module.exports = { calculateETA };
