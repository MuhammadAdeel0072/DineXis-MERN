const express = require('express');
const router = express.Router();
const {
  getRiders, getRiderCash, settle, listSettlements, approve,
} = require('../controllers/deliveryController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('riders.settle'));

router.get('/riders', getRiders);
router.get('/riders/:id/cash', getRiderCash);
router.post('/riders/:id/settle', settle);
router.get('/settlements', listSettlements);
router.post('/settlements/:id/approve', requirePermission('shifts.manage'), approve);

module.exports = router;
