const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Review = require('../models/Review');

// @desc    Get all reviews
// @route   GET /api/reviews
const getReviews = asyncHandler(async (req, res) => {
    const { rating } = req.query;
    // Public listing only ever exposes published reviews; flagged/archived
    // reviews are moderation state, not public content.
    let query = { status: 'published' };

    if (rating !== undefined) {
        const ratingNum = Number(rating);
        if (!Number.isFinite(ratingNum)) {
            res.status(400);
            throw new Error('Invalid rating filter');
        }
        query.rating = ratingNum;
    }

    const reviews = await Review.find(query)
        .populate('user', 'firstName lastName avatar')
        .sort({ createdAt: -1 });
        
    res.json(reviews);
});

// @desc    Update review status (Flag/Archive)
// @route   PUT /api/reviews/:id
const updateReviewStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['published', 'flagged', 'archived'].includes(status)) {
        res.status(400);
        throw new Error('Invalid review status');
    }
    const review = await Review.findById(req.params.id);

    if (review) {
        review.status = status;
        await review.save();
        res.json({ message: `Review status updated to ${status}` });
    } else {
        res.status(404);
        throw new Error('Review not found');
    }
});

// @desc    Submit a review (Customer)
// @route   POST /api/reviews
const submitReview = asyncHandler(async (req, res) => {
    const { rating, comment, orderId } = req.body;
    const ratingNum = Number(rating);
    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5 || typeof comment !== 'string' || !comment.trim()) {
        res.status(400);
        throw new Error('A rating between 1 and 5 and a comment are required');
    }
    if (orderId !== undefined && orderId !== null && !mongoose.Types.ObjectId.isValid(orderId)) {
        res.status(400);
        throw new Error('Invalid order id');
    }

    const review = await Review.create({
        user: req.user._id,
        order: orderId,
        rating: ratingNum,
        comment: comment.trim().slice(0, 2000)
    });
    
    res.status(201).json(review);
});

module.exports = {
    getReviews,
    updateReviewStatus,
    submitReview
};
