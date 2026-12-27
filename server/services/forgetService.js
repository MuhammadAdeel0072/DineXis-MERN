// Deleting an account: the person goes, the restaurant's records stay.
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const Subscription = require('../models/Subscription');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const { httpError } = require('./httpError');

const GONE = 'Removed';

/** Call inside the transaction that deletes the user. */
const forgetCustomer = async (userId) => {
  const user = { user: userId };
  if (await Order.exists({ ...user, status: { $nin: ['DELIVERED', 'CANCELLED'] } })) {
    throw httpError(409, 'You have an order that is not finished yet. Delete your account when it is.');
  }
  if (await Subscription.exists({ ...user, status: { $in: ['ACTIVE', 'PAUSED'] } })) {
    throw httpError(409, 'Stop your meal plan before you delete your account.');
  }
  if (await Reservation.exists({ ...user, status: { $in: ['Pending', 'Confirmed', 'Seated'] }, reservationDate: { $gte: new Date(Date.now() - 24 * 3600000) } })) {
    throw httpError(409, 'You have a table booked. Cancel it before you delete your account.');
  }
  await Order.updateMany(user, {
    $set: { shippingAddress: { fullName: GONE, phoneNumber: GONE, address: GONE } },
    $unset: { specialInstructions: 1, 'orderItems.$[].notes': 1 },
  });
  await Reservation.updateMany(user, { $set: { phone: GONE }, $unset: { guestName: 1, specialRequests: 1, occasion: 1 } });
  await Subscription.updateMany(user, { $unset: { customerName: 1, email: 1, phone: 1, address: 1 } });
  await Review.updateMany(user, { $set: { isPublic: false } }); // what they said stays, for the restaurant only
  await Notification.deleteMany(user);
};

module.exports = { forgetCustomer };
