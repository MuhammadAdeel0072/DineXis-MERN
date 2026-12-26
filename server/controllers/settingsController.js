const asyncHandler = require('express-async-handler');
const { getSettings, unconfirmedSettings, updateSettings } = require('../services/settingsService');
const { businessDate } = require('../services/businessDay');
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

module.exports = { readSettings, readUnconfirmed, changeSettings };
