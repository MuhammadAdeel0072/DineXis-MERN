const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { httpError } = require('../services/httpError');

// @desc    My notices, newest first
// @route   GET /api/notifications?page
const getNotifications = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 30;
  const mine = { user: req.user._id };
  const [notifications, total, unread] = await Promise.all([
    Notification.find(mine).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).select('order kind title body readAt createdAt').lean(),
    Notification.countDocuments(mine),
    Notification.countDocuments({ ...mine, readAt: { $exists: false } }),
  ]);
  res.json({ notifications, unread, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// @route   POST /api/notifications/read {ids} or {all: true}
const markRead = asyncHandler(async (req, res) => {
  const { ids, all } = req.body;
  if (all !== true && (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id)))) throw httpError(400, 'Choose which notices were read');
  await Notification.updateMany({ user: req.user._id, readAt: { $exists: false }, ...(all !== true && { _id: { $in: ids } }) }, { $set: { readAt: new Date() } });
  res.json({ unread: await Notification.countDocuments({ user: req.user._id, readAt: { $exists: false } }) });
});

module.exports = { getNotifications, markRead };
