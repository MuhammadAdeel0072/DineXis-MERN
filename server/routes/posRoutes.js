const express = require('express');
const router = express.Router();
const { quote, createCounterOrder, payCounterOrder } = require('../controllers/posController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('pos.use'));
router.post('/quote', quote);
router.post('/orders', createCounterOrder);
router.post('/orders/:id/pay', payCounterOrder);

module.exports = router;
