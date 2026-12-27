const express = require('express');
const router = express.Router();
const {
  listTables, getTable, createTable, updateTable, deleteTable, orderForTable, moveBill, joinBill, splitBill, removeItem, markServed,
} = require('../controllers/tableController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('tables.use'));
router.route('/').get(listTables).post(requirePermission('tables.manage'), createTable);
router.post('/bills/:orderId/move', moveBill);
router.post('/bills/:orderId/join', joinBill);
router.post('/bills/:orderId/split', splitBill);
router.post('/bills/:orderId/served', markServed);
// The dish was already sent to the kitchen, so a manager decides.
router.post('/bills/:orderId/remove', requirePermission('orders.cancel'), removeItem);
router.post('/:id/orders', orderForTable);
router.route('/:id').get(getTable).put(requirePermission('tables.manage'), updateTable).delete(requirePermission('tables.manage'), deleteTable);

module.exports = router;
