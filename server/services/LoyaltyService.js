const User = require('../models/User');

/**
 * Points for a delivered order: 1 for every Rs. 10. Call inside the transaction
 * that finishes the order, which also remembers what was given, so an order
 * counts once.
 *   Silver from 500 points, Gold from 1500, Platinum from 5000.
 */
const awardPoints = async (order) => {
  const points = Math.floor(order.totalPrice / 10);
  if (!order.user || order.loyaltyPointsEarned || points <= 0) return;
  order.loyaltyPointsEarned = points;
  await User.updateOne({ _id: order.user }, [
    { $set: { loyaltyPoints: { $add: [{ $ifNull: ['$loyaltyPoints', 0] }, points] } } },
    { $set: { loyaltyTier: { $switch: {
      branches: [[5000, 'Platinum'], [1500, 'Gold'], [500, 'Silver']].map(([from, then]) => ({ case: { $gte: ['$loyaltyPoints', from] }, then })),
      default: 'Bronze',
    } } } },
  ], { updatePipeline: true });
};

module.exports = { awardPoints };
