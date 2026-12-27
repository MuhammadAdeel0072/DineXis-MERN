const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const RiderSettlement = require('../models/RiderSettlement');
const { mayDo } = require('../middleware/authMiddleware');
const { cleanText } = require('../services/orderService');
const { readAmount } = require('../services/money');
const { httpError } = require('../services/httpError');
const {
  assignRider, failDelivery, cashHeldBy, listRiders, settleRider, approveSettlement,
} = require('../services/riderService');

const riderIdOf = (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Rider not found');
  return req.params.id;
};

// @desc    Give an order to a rider, change the rider, or take it back
// @route   PUT /api/orders/:id/rider {riderId: id|null, reason}
const setOrderRider = asyncHandler(async (req, res) => {
  const { riderId } = req.body;
  if (riderId !== null && typeof riderId !== 'string') throw httpError(400, 'Choose a rider');
  res.json(await assignRider(req.params.id, riderId, { actor: req.user, reason: cleanText(req.body.reason, 300) }));
});

// @desc    Report a failed delivery when the rider cannot
// @route   POST /api/orders/:id/delivery-failed {reason, note}
const reportFailure = asyncHandler(async (req, res) => {
  res.json(await failDelivery(req.params.id, req.body, { actor: req.user }));
});

// @desc    Riders with their open deliveries and the cash they hold
// @route   GET /api/delivery/riders
const getRiders = asyncHandler(async (req, res) => {
  res.json({ riders: await listRiders() });
});

// @desc    The orders whose cash a rider still holds
// @route   GET /api/delivery/riders/:id/cash
const getRiderCash = asyncHandler(async (req, res) => {
  res.json(await cashHeldBy(riderIdOf(req)));
});

// @desc    Receive a rider's cash into my open drawer
// @route   POST /api/delivery/riders/:id/settle {expectedCash, receivedCash, reason}
const settle = asyncHandler(async (req, res) => {
  const settlement = await settleRider(riderIdOf(req), {
    actor: req.user,
    expectedCash: readAmount(req.body.expectedCash, 'Open the rider again and count the cash', { zero: true }),
    receivedCash: readAmount(req.body.receivedCash, 'Count the cash and enter it', { zero: true }),
    reason: cleanText(req.body.reason, 300),
  });
  res.status(201).json(settlement);
});

// @desc    Settlements, newest first: those I received, or all for a manager
// @route   GET /api/delivery/settlements?status&page&limit
const listSettlements = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const filter = mayDo(req, 'shifts.manage') ? {} : { receivedBy: req.user._id };
  if (['review', 'done'].includes(req.query.status)) filter.status = req.query.status;
  const settlements = await RiderSettlement.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
    .populate('rider receivedBy approvedBy', 'firstName lastName').lean();
  const total = await RiderSettlement.countDocuments(filter);
  res.json({ settlements, page, pages: Math.max(1, Math.ceil(total / limit)), total });
});

// @desc    Accept a difference. Never by the person who received the cash.
// @route   POST /api/delivery/settlements/:id/approve {note}
const approve = asyncHandler(async (req, res) => {
  res.json(await approveSettlement(req.params.id, { actor: req.user, note: cleanText(req.body.note, 300) }));
});

module.exports = { setOrderRider, reportFailure, getRiders, getRiderCash, settle, listSettlements, approve };
