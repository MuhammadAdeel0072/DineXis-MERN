const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const loyalty = require('../services/LoyaltyService');
const { httpError } = require('../services/httpError');

// @route   GET /api/loyalty/me
const mine = asyncHandler(async (req, res) => { res.json(await loyalty.statusFor(req.user._id)); });
// @desc    Use the code of the friend who invited me
// @route   POST /api/loyalty/join {code}
const join = asyncHandler(async (req, res) => {
  await loyalty.joinReferral(req.user._id, req.body.code);
  res.json(await loyalty.statusFor(req.user._id));
});

// @route   GET /api/loyalty/program
const program = asyncHandler(async (req, res) => { res.json({ program: await loyalty.getProgram(), overview: await loyalty.overview(), differences: (await loyalty.findDifferences()).length }); });
// @route   PUT /api/loyalty/program
const change = asyncHandler(async (req, res) => { res.json({ program: await loyalty.saveProgram(req.body, req.user) }); });
// @route   GET /api/loyalty/customers/:id
const customer = asyncHandler(async (req, res) => {
  const user = mongoose.isValidObjectId(req.params.id) && await User.findById(req.params.id).select('firstName lastName email loyaltyPoints loyaltyTier loyaltyEarned').lean();
  if (!user) throw httpError(404, 'Customer not found');
  res.json({ ...user, transactions: await loyalty.history(user._id) });
});
// @route   POST /api/loyalty/customers/:id/adjust {points, reason, requestId}
const adjust = asyncHandler(async (req, res) => { res.json({ loyaltyPoints: await loyalty.adjustPoints(req.params.id, req.body, req.user) }); });

module.exports = { mine, join, program, change, customer, adjust };
