const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const Order = require('../models/Order');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { noteReply, sendNotices } = require('../services/notificationService');
const { cleanText } = require('../services/orderService');
const { httpError } = require('../services/httpError');

const STARS = [5, 4, 3, 2, 1];
const readStars = (value) => {
  if (value === undefined || value === '') return undefined;
  const stars = Number(value);
  if (!STARS.includes(stars)) throw httpError(400, 'Choose 1 to 5 stars');
  return stars;
};

// @desc    What guests said, as far as they and the restaurant agreed to show it
// @route   GET /api/reviews
// @access  Public
const getReviews = asyncHandler(async (req, res) => {
  const rating = readStars(req.query.rating);
  const reviews = await Review.find({ status: 'published', isPublic: true, ...(rating && { rating }) })
    .populate('user', 'firstName').sort({ createdAt: -1 }).limit(50).lean();
  res.json(reviews.map((r) => ({ _id: r._id, name: r.user?.firstName || 'A guest', rating: r.rating, comment: r.comment, reply: r.reply ?? null, createdAt: r.createdAt })));
});

// @desc    All feedback, for the restaurant
// @route   GET /api/reviews/all?rating&status&page
const getFeedback = asyncHandler(async (req, res) => {
  const rating = readStars(req.query.rating);
  const status = cleanText(req.query.status, 20);
  if (status && !Review.schema.path('status').enumValues.includes(status)) throw httpError(400, 'Unknown status');
  const filter = { ...(rating && { rating }), ...(status && { status }) };
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 20;
  const [reviews, total, byStars] = await Promise.all([
    Review.find(filter).populate('user', 'firstName lastName').populate('order', 'orderNumber orderType shippingAddress.phoneNumber')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Review.countDocuments(filter),
    Review.aggregate([{ $group: { _id: '$rating', count: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(STARS.map((s) => [s, byStars.find((b) => b._id === s)?.count || 0]));
  const all = STARS.reduce((sum, s) => sum + counts[s], 0);
  res.json({
    reviews: reviews.map((r) => ({
      _id: r._id, rating: r.rating, comment: r.comment, status: r.status, mayPublish: r.isPublic, reply: r.reply, repliedAt: r.repliedAt, createdAt: r.createdAt,
      name: `${r.user?.firstName || ''} ${r.user?.lastName || ''}`.trim() || 'Deleted account',
      orderNumber: r.order?.orderNumber, orderType: r.order?.orderType, phone: r.order?.shippingAddress?.phoneNumber,
    })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)), counts,
    average: all ? Math.round((STARS.reduce((sum, s) => sum + s * counts[s], 0) / all) * 10) / 10 : null,
  });
});

// @desc    Publish, set aside or answer feedback
// @route   PUT /api/reviews/:id {status, reply}
const updateReview = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (status !== undefined && !['published', 'flagged', 'archived'].includes(status)) throw httpError(400, 'Invalid review status');
  const reply = req.body.reply === undefined ? undefined : cleanText(req.body.reply, 1000);
  if (reply === '') throw httpError(400, 'Write an answer');
  if (status === undefined && reply === undefined) throw httpError(400, 'Nothing to change');
  const { review, order } = await runInTransaction(async () => {
    const found = mongoose.isValidObjectId(req.params.id) && await Review.findById(req.params.id);
    if (!found) throw httpError(404, 'Review not found');
    if (status === 'published' && !found.isPublic) throw httpError(409, 'The guest did not agree to show this to others');
    if (status) found.status = status;
    const answered = reply !== undefined && reply !== found.reply;
    if (answered) Object.assign(found, { reply, repliedAt: new Date(), repliedBy: req.user._id });
    if (!found.isModified()) return { review: found };
    await found.save();
    const about = found.order && await Order.findById(found.order).lean();
    if (answered && about) await noteReply(about, reply);
    await recordAudit(req.user, answered ? 'feedback.answered' : 'feedback.sorted', `${answered ? 'Answered' : `Marked as ${status}`} the ${found.rating}-star feedback${about ? ` on order ${about.orderNumber}` : ''}`, { entity: 'review', entityId: found._id });
    return { review: found, order: about };
  });
  if (order) await (process.env.VERCEL ? sendNotices(order) : void sendNotices(order));
  res.json(review);
});

// @desc    One review for each delivered order of one's own
// @route   POST /api/reviews {orderId, rating, comment, mayPublish}
const submitReview = asyncHandler(async (req, res) => {
  const { rating, comment = '', orderId, mayPublish = false } = req.body;
  if (!STARS.includes(rating)) throw httpError(400, 'Choose 1 to 5 stars');
  if (typeof comment !== 'string' || typeof mayPublish !== 'boolean') throw httpError(400, 'Write your comment as text');
  if (typeof orderId !== 'string' || !mongoose.isValidObjectId(orderId)) throw httpError(400, 'Choose the order this is about');
  const review = await runInTransaction(async () => {
    const order = await Order.findOne({ _id: orderId, user: req.user._id });
    if (!order) throw httpError(404, 'Order not found');
    if (order.status !== 'DELIVERED') throw httpError(409, 'You can rate this order once you have it');
    if (order.reviewedAt || await Review.exists({ order: order._id, user: req.user._id })) throw httpError(409, 'You have already rated this order');
    order.reviewedAt = new Date(); // also makes a second tap at the same moment wait and see this
    await order.save();
    const [saved] = await Review.create([{ branch: order.branch, user: req.user._id, order: order._id, onceKey: String(order._id), rating, comment: comment.trim().slice(0, 2000), isPublic: mayPublish }]);
    return saved;
  });
  res.status(201).json({ _id: review._id, order: review.order, rating: review.rating, comment: review.comment, mayPublish: review.isPublic, createdAt: review.createdAt });
});

module.exports = { getReviews, getFeedback, updateReview, submitReview };
