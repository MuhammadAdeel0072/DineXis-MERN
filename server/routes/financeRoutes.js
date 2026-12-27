const express = require('express');
const router = express.Router();
const {
  getDay, getTrend, createMatch, approveMatch, createClosing, listClosings, exportClosing, getProfit, getDishCosts, updateDishCost,
} = require('../controllers/financeController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('finance.view'));

router.get('/days/:day', getDay);
router.get('/trend', getTrend);
router.post('/reconciliations', requirePermission('day.close'), createMatch);
router.post('/reconciliations/:id/approve', requirePermission('day.close'), approveMatch);
router.route('/closings').get(listClosings).post(requirePermission('day.close'), createClosing);
router.get('/closings/:day/export/:format', exportClosing);

// Profit and what dishes cost are the owner's.
router.get('/profit', requirePermission('owner'), getProfit);
router.get('/dish-costs', requirePermission('owner'), getDishCosts);
router.put('/dish-costs/:productId', requirePermission('owner'), updateDishCost);

module.exports = router;
