const express = require('express');
const router = express.Router();
const {
  getInventory, updateTracking, createAdjustment, getMovements,
} = require('../controllers/inventoryController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('stock.manage'));

router.get('/', getInventory);
router.get('/movements', getMovements);
router.put('/:id/tracking', updateTracking);
router.post('/:id/adjustments', createAdjustment);

module.exports = router;
