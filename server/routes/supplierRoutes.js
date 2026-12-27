const express = require('express');
const router = express.Router();
const { getSuppliers, getSupplier, createSupplier, updateSupplier, createPayment } = require('../controllers/purchaseController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('stock.manage'));
router.route('/').get(getSuppliers).post(createSupplier);
router.route('/:id').get(getSupplier).put(updateSupplier);
router.post('/:id/payments', requirePermission('expenses.manage'), createPayment);

module.exports = router;
