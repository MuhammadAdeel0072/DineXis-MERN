const express = require('express');
const router = express.Router();
const {
  addOrderItems,
  quoteOrder,
  getOrderById,
  updateOrderToPaid,
  updateOrderStatus,
  cancelOrder,
  setPriority,
  getMyOrders,
  getOrders,
  getOrderReceipt,
  getUserOrderHistory,
  reorderItems
} = require('../controllers/orderController');
const { setOrderRider, reportFailure } = require('../controllers/deliveryController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const { admin, adminOr } = require('../middleware/adminMiddleware');
const { isChef } = require('../middleware/chefMiddleware');

router.route('/')
  .post(protect, addOrderItems)
  .get(protect, adminOr('orders.view'), getOrders);

router.post('/quote', protect, quoteOrder);

// Reorder routes (MUST be before /:id catch-all)
router.route('/user-history')
  .get(protect, getUserOrderHistory);

router.route('/reorder')
  .post(protect, reorderItems);

router.route('/myorders')
  .get(protect, getMyOrders);

router.route('/:id')
  .get(protect, getOrderById);

router.route('/:id/receipt')
  .get(protect, getOrderReceipt);

// Marking paid is the admin manual-payment verification step; customers
// must not be able to mark their own order paid.
router.route('/:id/pay')
  .put(protect, admin, updateOrderToPaid);

router.route('/:id/status')
  .put(protect, adminOr('orders.view'), updateOrderStatus);

// Customers may cancel their own order before the restaurant starts it.
router.route('/:id/cancel')
  .post(protect, cancelOrder);

router.route('/:id/priority')
  .patch(protect, requirePermission('orders.manage'), setPriority);

router.route('/:id/rider')
  .put(protect, requirePermission('riders.assign'), setOrderRider);

router.route('/:id/delivery-failed')
  .post(protect, requirePermission('orders.manage'), reportFailure);

// Chef Action APIs
const { startCooking, markReady, dispatchOrder } = require('../controllers/orderController');

// Kitchen transitions are chef/admin only (previously any authenticated
// customer could start/ready/dispatch any order).
router.route('/:id/start')
  .put(protect, isChef, startCooking);

router.route('/:id/ready')
  .put(protect, isChef, markReady);

router.route('/:id/dispatch')
  .put(protect, isChef, dispatchOrder);

module.exports = router;
