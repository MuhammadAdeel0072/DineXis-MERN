const asyncHandler = require('express-async-handler');
const { getSettings, unconfirmedSettings, updateSettings } = require('../services/settingsService');
const { businessDate } = require('../services/businessDay');
const { addRate, removeRate, listRates } = require('../services/taxService');
const { cleanText } = require('../services/orderService');
const { emitEvent } = require('../services/socketService');

// @desc    Delivery fee, tax and opening rules used at checkout
// @route   GET /api/settings
// @access  Public
const readSettings = asyncHandler(async (req, res) => {
  const settings = await getSettings();
  res.json({ ...settings, businessDate: businessDate(new Date(), settings) });
});

// @desc    Figures the owner still has to decide
// @route   GET /api/settings/unconfirmed
// @access  Private/Admin
const readUnconfirmed = asyncHandler(async (req, res) => {
  res.json({ unconfirmed: await unconfirmedSettings() });
});

// @desc    Change business settings
// @route   PUT /api/settings
// @access  Private/Admin
const changeSettings = asyncHandler(async (req, res) => {
  await updateSettings(req.body, req.user);
  emitEvent(null, 'adminAction', { type: 'settingsUpdate' });
  res.json(await getSettings());
});

// @desc    The tax table: rates for each way to pay, and when they start
// @route   GET /api/settings/taxes
const readTaxes = asyncHandler(async (req, res) => {
  const settings = await getSettings();
  res.json({ rates: await listRates(), current: settings.taxRates, today: businessDate(new Date(), settings) });
});

// @route   POST /api/settings/taxes {from, rates: {cash, EasyPaisa, JazzCash, Bank}, note}
const addTax = asyncHandler(async (req, res) => {
  const saved = await addRate({ from: req.body.from, rates: req.body.rates, note: cleanText(req.body.note, 200) }, { actor: req.user, settings: await getSettings() });
  emitEvent(null, 'adminAction', { type: 'settingsUpdate' });
  res.status(201).json(saved);
});

// @desc    Take back rates that have not started
// @route   DELETE /api/settings/taxes/:id
const deleteTax = asyncHandler(async (req, res) => {
  await removeRate(req.params.id, { actor: req.user, settings: await getSettings() });
  res.json({ message: 'Tax rates removed' });
});

module.exports = { readSettings, readUnconfirmed, changeSettings, readTaxes, addTax, deleteTax };
