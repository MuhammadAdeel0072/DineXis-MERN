const express = require('express');
const router = express.Router();
const { available, start, status } = require('../controllers/onlineController');
const { protect } = require('../middleware/authMiddleware');

router.get('/', available);
router.route('/orders/:orderId').get(protect, status).post(protect, start);

module.exports = router;
