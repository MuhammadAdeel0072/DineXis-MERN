const asyncHandler = require('express-async-handler');
const lists = require('../services/checklistService');

// @route   GET /api/checklists?day
const getDay = asyncHandler(async (req, res) => { res.json(await lists.viewDay(req.query.day)); });
// @route   POST /api/checklists/:id/items/:itemId/tick {done}
const tick = asyncHandler(async (req, res) => {
  await lists.setTick(req.params.id, req.params.itemId, req.body.done, req.user);
  res.json(await lists.viewDay());
});
// @desc    The lists themselves are the owner's
const add = asyncHandler(async (req, res) => { res.status(201).json(await lists.saveList(null, req.body, req.user)); });
const change = asyncHandler(async (req, res) => { res.json(await lists.saveList(req.params.id, req.body, req.user)); });
const remove = asyncHandler(async (req, res) => { await lists.removeList(req.params.id, req.user); res.json({ message: 'Checklist removed' }); });

module.exports = { getDay, tick, add, change, remove };
