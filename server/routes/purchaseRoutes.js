const express = require('express');
const router = express.Router();
const { createPurchase, getPurchases, cancelPurchase, createOrder, getOrders, endOrder } = require('../controllers/purchaseController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('stock.manage'));
router.route('/').get(getPurchases).post(createPurchase);
router.route('/orders').get(getOrders).post(createOrder);
router.post('/orders/:id/end', endOrder);
router.post('/:id/cancel', cancelPurchase);

module.exports = router;
