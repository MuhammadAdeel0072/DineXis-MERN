const express = require('express');
const asyncHandler = require('express-async-handler');
const Picture = require('../models/Picture');

const router = express.Router();

// @desc    One photo. Its address never shows another photo, so it may be kept.
// @route   GET /api/pictures/:id
// @access  Public, for whoever knows the address
router.get('/:id', asyncHandler(async (req, res) => {
  const picture = /^[0-9a-f]{32}$/.test(req.params.id) && await Picture.findById(req.params.id).lean();
  if (!picture) return res.status(404).json({ message: 'Picture not found' });
  res.set({ 'content-type': picture.type, 'cache-control': 'public, max-age=31536000, immutable' });
  return res.end(Buffer.from(picture.data.buffer));
}));

module.exports = router;
