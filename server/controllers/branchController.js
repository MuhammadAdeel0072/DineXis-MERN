const asyncHandler = require('express-async-handler');
const branches = require('../services/branchService');
const Order = require('../models/Order');
const { emitEvent } = require('../services/socketService');
const { moneyMoved, summarise } = require('../services/salesService');
const { expenseFigures } = require('../services/expenseService');
const { readRange } = require('./reportController');
const { currentBranch } = require('../services/branchScope');

const changed = () => emitEvent(null, 'adminAction', { type: 'branchUpdate' });

// @desc    Where we are, and whether each branch takes online orders now
// @route   GET /api/branches
// @access  Public
const list = asyncHandler(async (req, res) => {
  res.json({ branches: (await branches.listBranches()).filter((b) => b.isActive) });
});

// @route   GET /api/branches/all
const listAll = asyncHandler(async (req, res) => { res.json({ branches: await branches.listBranches() }); });

// @desc    The branch this person works at (an owner: the chosen one, or all)
// @route   GET /api/branches/mine
const listMine = asyncHandler(async (req, res) => {
  const at = currentBranch();
  const all = await branches.listBranches();
  res.json({ branches: at === undefined ? all : all.filter((b) => (at ? b._id === String(at) : b.isMain)) });
});

// @route   POST /api/branches, PUT /api/branches/:id {name, address, phone, isActive}
const add = asyncHandler(async (req, res) => {
  const branch = await branches.saveBranch(null, req.body, req.user);
  changed();
  res.status(201).json(branch);
});
const change = asyncHandler(async (req, res) => {
  const branch = await branches.saveBranch(req.params.id, req.body, req.user);
  changed();
  res.json(branch);
});

// @desc    Stop or start online orders at one branch
// @route   POST /api/branches/:id/ordering {isPaused, reason}
const setOrdering = asyncHandler(async (req, res) => {
  const branch = await branches.setOrdering(req.params.id, req.body, req.user);
  changed();
  res.json(branch);
});

// @desc    The branches side by side
// @route   GET /api/branches/compare?date | startDate&endDate
const compare = asyncHandler(async (req, res) => {
  const range = await readRange(req.query);
  const when = range && { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) };
  const rows = await branches.compareBranches(async () => {
    const { received, tax, refunds, net } = summarise(await moneyMoved(range));
    return {
      received, tax, refunds, net, expenses: (await expenseFigures(range)).total,
      orders: await Order.countDocuments({ ...(when && { createdAt: when }), status: { $ne: 'CANCELLED' }, isSubscriptionOrder: { $ne: true }, mergedInto: null }),
    };
  });
  res.json({ rows });
});

module.exports = { list, listAll, listMine, add, change, setOrdering, compare };
