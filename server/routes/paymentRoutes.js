const express = require('express');
const router = express.Router();
const {
  getPaymentConfig, updatePaymentConfig, listPayments, orderPayments, verifyPayment, rejectPayment, changeToCash, refundPayment, submitReference,
} = require('../controllers/paymentController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/config')
    .get(getPaymentConfig)
    .put(protect, admin, updatePaymentConfig);

router.get('/', protect, requirePermission('payments.view'), listPayments);

router.get('/orders/:orderId', protect, requirePermission('payments.view'), orderPayments);
router.put('/orders/:orderId/reference', protect, submitReference);
router.post('/orders/:orderId/verify', protect, requirePermission('payments.verify'), verifyPayment);
router.post('/orders/:orderId/reject', protect, requirePermission('payments.verify'), rejectPayment);
router.post('/orders/:orderId/switch-to-cash', protect, requirePermission('payments.verify'), changeToCash);
router.post('/orders/:orderId/refund', protect, requirePermission('payments.refund'), refundPayment);

module.exports = router;
