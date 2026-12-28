const asyncHandler = require('express-async-handler');
const online = require('../services/onlinePaymentService');

// @desc    Whether customers can pay online now
// @route   GET /api/online
const available = asyncHandler(async (req, res) => { res.json({ available: await online.isAvailable() }); });
// @desc    The payment page for my order
// @route   POST /api/online/orders/:orderId
const start = asyncHandler(async (req, res) => { res.json(await online.start(req.params.orderId, req.user)); });
// @desc    Whether my order was paid, as the provider says
// @route   GET /api/online/orders/:orderId
const status = asyncHandler(async (req, res) => { res.json(await online.statusOf(req.params.orderId, req.user)); });

module.exports = { available, start, status };
