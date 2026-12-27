const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const finance = require('../services/financeService');
const { profitReport, listDishCosts, setDishCost } = require('../services/profitService');
const { sendClosingEmail } = require('../services/emailService');
const { generatePDFReport, generateExcelReport } = require('../services/reportService');
const { closingRows } = require('../services/closingReport');
const { readRange } = require('./reportController');
const { TRANSFERS } = require('../services/paymentRules');
const { cleanText } = require('../services/orderService');
const { httpError } = require('../services/httpError');
const { readAmount } = require('../services/money');

const pageOf = (req, size = 20) => ({
  page: Math.max(1, parseInt(req.query.page, 10) || 1), limit: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || size)),
});

// @desc    A day's money, and what must be done before closing it
// @route   GET /api/finance/days/:day   (a date, or "today")
const getDay = asyncHandler(async (req, res) => {
  res.json(await finance.viewDay(req.params.day, req.user));
});

// @desc    Sales of the last days
// @route   GET /api/finance/trend?days
const getTrend = asyncHandler(async (req, res) => {
  res.json({ days: await finance.trend(Math.min(31, Math.max(2, parseInt(req.query.days, 10) || 7))) });
});

// @desc    Compare a wallet or bank statement with the day's records
// @route   POST /api/finance/reconciliations {day, account, moneyIn, moneyOut, reason}
const createMatch = asyncHandler(async (req, res) => {
  const { account } = req.body;
  if (!TRANSFERS.includes(account)) throw httpError(400, 'Choose EasyPaisa, JazzCash or Bank');
  res.status(201).json(await finance.matchAccount({
    day: cleanText(req.body.day, 10),
    account,
    moneyIn: readAmount(req.body.moneyIn, 'Enter the money received on the statement', { zero: true }),
    moneyOut: readAmount(req.body.moneyOut, 'Enter the money sent on the statement', { zero: true }),
    reason: cleanText(req.body.reason, 300),
  }, req.user));
});

// @desc    Accept a difference. Never by the person who found it.
// @route   POST /api/finance/reconciliations/:id/approve {note}
const approveMatch = asyncHandler(async (req, res) => {
  res.json(await finance.approveMatch(req.params.id, { actor: req.user, note: cleanText(req.body.note, 300) }));
});

const tellOwners = async (closing) => {
  const owners = await User.find({ role: 'admin', isActive: { $ne: false } }).select('email').lean();
  const sent = Promise.all(owners.filter((o) => o.email).map((o) => sendClosingEmail(o.email, closing)));
  // The day is closed already: a slow mail server must not hold up the till.
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve([]), 8000); });
  const results = await Promise.race([sent, late]);
  clearTimeout(timer);
  return results.some(Boolean);
};

// @desc    Close and lock a day
// @route   POST /api/finance/closings {day, reasons: {key: text}, note}
const createClosing = asyncHandler(async (req, res) => {
  const given = req.body.reasons && typeof req.body.reasons === 'object' ? req.body.reasons : {};
  const closing = await finance.closeDay(cleanText(req.body.day, 20), {
    actor: req.user,
    reasons: Object.fromEntries(Object.entries(given).map(([key, text]) => [key, cleanText(text, 300)])),
    note: cleanText(req.body.note, 500),
  });
  const emailed = await tellOwners(closing).catch((error) => { console.error('Closing email failed:', error.message); return false; });
  res.status(201).json({ ...finance.closingFor(closing, req.user), emailed });
});

// @route   GET /api/finance/closings?page&limit
const listClosings = asyncHandler(async (req, res) => {
  res.json(await finance.listClosings(pageOf(req)));
});

// @route   GET /api/finance/closings/:day/export/:format
const exportClosing = asyncHandler(async (req, res) => {
  const closing = await finance.getClosing(req.params.day);
  if (!closing) throw httpError(404, 'This day is not closed');
  const { title, headers, rows } = closingRows(finance.closingFor(closing, req.user));
  if (req.params.format === 'pdf') generatePDFReport(res, title, headers, rows);
  else await generateExcelReport(res, title, headers, rows);
});

// @route   GET /api/finance/profit?startDate&endDate
const getProfit = asyncHandler(async (req, res) => {
  res.json(await profitReport(await readRange(req.query)));
});

// @route   GET /api/finance/dish-costs
const getDishCosts = asyncHandler(async (req, res) => {
  res.json({ dishes: await listDishCosts() });
});

// @desc    Say what a dish costs from now on; null when it is not known
// @route   PUT /api/finance/dish-costs/:productId {cost, variantName}
const updateDishCost = asyncHandler(async (req, res) => {
  const cost = req.body.cost === null ? null : readAmount(req.body.cost, 'Enter what the dish costs to make', { zero: true });
  res.json(await setDishCost(req.params.productId, { cost, variantName: cleanText(req.body.variantName, 100), actor: req.user }));
});

module.exports = {
  getDay, getTrend, createMatch, approveMatch, createClosing, listClosings, exportClosing, getProfit, getDishCosts, updateDishCost,
};
