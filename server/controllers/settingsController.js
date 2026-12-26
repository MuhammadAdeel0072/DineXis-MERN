const asyncHandler = require('express-async-handler');
const { getSettings, updateSettings } = require('../services/settingsService');
const { emitEvent } = require('../services/socketService');

// @desc    Delivery fee, tax and opening rules used at checkout
// @route   GET /api/settings
// @access  Public
const readSettings = asyncHandler(async (req, res) => {
  res.json(await getSettings());
});

// @desc    Change business settings
// @route   PUT /api/settings
// @access  Private/Admin
const changeSettings = asyncHandler(async (req, res) => {
  await updateSettings(req.body, req.user);
  emitEvent(null, 'adminAction', { type: 'settingsUpdate' });
  res.json(await getSettings());
});

module.exports = { readSettings, changeSettings };
