const express = require('express');
const router = express.Router();
const { getReviews, getFeedback, updateReview, submitReview } = require('../controllers/reviewController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.get('/', getReviews);
router.post('/', protect, submitReview);
router.get('/all', protect, requirePermission('feedback.manage'), getFeedback);
router.put('/:id', protect, requirePermission('feedback.manage'), updateReview);

module.exports = router;
