const asyncHandler = require('express-async-handler');
const Expense = require('../models/Expense');
const { recordExpense, voidExpense, visibleTo } = require('../services/expenseService');
const { readRange } = require('./reportController');
const { cleanText } = require('../services/orderService');
const { httpError } = require('../services/httpError');
const { readAmount, round } = require('../services/money');

// @desc    Record money spent
// @route   POST /api/expenses {title, amount, category, paidFrom, day, supplier, reference, description, requestId}
const createExpense = asyncHandler(async (req, res) => {
  const { body } = req;
  const title = cleanText(body.title, 120);
  if (title.length < 2) throw httpError(400, 'Say what the money was spent on');
  const { expense, created } = await recordExpense({
    title,
    amount: readAmount(body.amount, 'Enter the amount'),
    category: body.category,
    paidFrom: body.paidFrom,
    supplier: cleanText(body.supplier, 120) || undefined,
    reference: cleanText(body.reference, 100) || undefined,
    description: cleanText(body.description, 500) || undefined,
  }, { actor: req.user, requestId: cleanText(body.requestId, 100), day: cleanText(body.day, 10) });
  res.status(created ? 201 : 200).json(expense);
});

// @desc    Expenses, newest first: my own, or everyone's for a manager
// @route   GET /api/expenses?startDate&endDate&category&page&limit
const listExpenses = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const range = await readRange(req.query);
  const rules = [visibleTo(req.user)];
  if (range) rules.push({ date: { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) } });
  if (Expense.EXPENSE_CATEGORIES.includes(req.query.category)) rules.push({ category: req.query.category });
  const filter = { $and: rules };
  const [expenses, total, active] = await Promise.all([
    Expense.find(filter).sort({ date: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .select('-requestKey').populate('addedBy voidedBy', 'firstName lastName').populate('shift', 'status').lean(),
    Expense.countDocuments(filter),
    Expense.find({ $and: [...rules, { voidedAt: null }] }).select('amount').lean(),
  ]);
  res.json({ expenses, page, pages: Math.max(1, Math.ceil(total / limit)), total, sum: round(active.reduce((s, e) => s + e.amount, 0)) });
});

// @desc    Cancel a wrong expense. It stays on record.
// @route   POST /api/expenses/:id/void {reason, cashReturned}
const cancelExpense = asyncHandler(async (req, res) => {
  const reason = cleanText(req.body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  res.json(await voidExpense(req.params.id, { actor: req.user, reason, cashReturned: req.body.cashReturned }));
});

module.exports = { createExpense, listExpenses, cancelExpense };
