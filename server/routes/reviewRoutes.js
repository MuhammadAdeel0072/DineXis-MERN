const express = require('express');
const router = express.Router();
const { getReviews, updateReviewStatus, submitReview } = require('../controllers/reviewController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.get('/', getReviews);
router.post('/', protect, submitReview);
// Moderation (flag/archive) is admin-only; previously any logged-in
// customer could change any review's status.
router.put('/:id', protect, admin, updateReviewStatus);

module.exports = router;
