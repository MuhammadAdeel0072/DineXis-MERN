const asyncHandler = require('express-async-handler');
const assistant = require('../services/assistantService');

// @route   GET /api/assistant
const overview = asyncHandler(async (req, res) => {
  const status = await assistant.statusFor(req.user);
  res.json({ ...status, notes: status.on ? await assistant.listNotes(req.user) : [] });
});
// @route   POST /api/assistant {topic, period, from, to}
const ask = asyncHandler(async (req, res) => {
  const { topic, period, from, to } = req.body;
  res.status(201).json(await assistant.ask({ topic, period, from, to }, req.user));
});
// @route   PUT /api/assistant/:id/suggestions/:suggestion {accepted}
const decide = asyncHandler(async (req, res) => { res.json(await assistant.decide(req.params.id, req.params.suggestion, req.body.accepted, req.user)); });

module.exports = { overview, ask, decide };
