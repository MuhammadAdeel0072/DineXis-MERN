const express = require('express');
const router = express.Router();
const { getRecommendations } = require('../services/RecommendationService');
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');

// @desc    Get recommendations based on cart items
// @route   GET /api/recommendations
// @access  Public
router.get('/', asyncHandler(async (req, res) => {
    const { cartItems } = req.query;
    const itemIds = (typeof cartItems === 'string' ? cartItems.split(',') : [])
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .slice(0, 50);
    
    const recommendations = await getRecommendations(itemIds);
    res.json(recommendations);
}));

module.exports = router;
