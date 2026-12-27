const asyncHandler = require('express-async-handler');
const { listZones, saveZone, removeZone, forVisitors } = require('../services/zoneService');
const { getSettings } = require('../services/settingsService');
const { emitEvent } = require('../services/socketService');

const changed = () => emitEvent(null, 'adminAction', { type: 'zoneUpdate' });

// @desc    Where we deliver and what it costs
// @route   GET /api/zones
// @access  Public
const readZones = asyncHandler(async (req, res) => {
  const [zones, settings] = [await listZones(), await getSettings()];
  res.json({ zones: zones.map((zone) => forVisitors(zone, settings)) });
});

// @route   GET /api/zones/all
const readAllZones = asyncHandler(async (req, res) => {
  const [zones, settings] = [await listZones(), await getSettings()];
  res.json({ zones: zones.map((zone) => ({ ...zone, ...forVisitors(zone, settings) })) });
});

// @desc    Areas and fees are the owner's decision
// @route   POST /api/zones, PUT /api/zones/:id
const addZone = asyncHandler(async (req, res) => {
  const zone = await saveZone(req.body, { actor: req.user });
  changed();
  res.status(201).json(zone);
});
const changeZone = asyncHandler(async (req, res) => {
  const zone = await saveZone(req.body, { id: req.params.id, actor: req.user });
  changed();
  res.json(zone);
});

// @desc    Stop or start delivering there, for example when no rider is free
// @route   PATCH /api/zones/:id/active {isActive}
const switchZone = asyncHandler(async (req, res) => {
  const zone = await saveZone({ isActive: req.body.isActive ?? null }, { id: req.params.id, actor: req.user });
  changed();
  res.json(zone);
});

// @route   DELETE /api/zones/:id
const deleteZone = asyncHandler(async (req, res) => {
  await removeZone(req.params.id, req.user);
  changed();
  res.json({ message: 'Zone removed' });
});

module.exports = { readZones, readAllZones, addZone, changeZone, switchZone, deleteZone };
