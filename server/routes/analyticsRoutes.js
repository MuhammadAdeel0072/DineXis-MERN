const express = require('express');
const router = express.Router();
const { getAdminStats } = require('../controllers/adminController');
const insights = require('../controllers/insightController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const { onlyAdmin } = require('../middleware/adminMiddleware');

// Analytics endpoints
router.get('/dashboard', protect, onlyAdmin, getAdminStats);

// The Insights pages. Managers see sales and service; what is left after costs is
// the owner's, as on the Profit page.
const sales = requirePermission('reports.sales');
const owner = requirePermission('owner');
router.get('/overview', protect, sales, insights.getOverview);
router.get('/sales', protect, sales, insights.getSales);
router.get('/bills', protect, sales, insights.getBills);
router.get('/menu', protect, sales, insights.getMenu);
router.get('/dishes/:product', protect, sales, insights.getDish);
router.get('/service', protect, sales, insights.getService);
router.get('/guests', protect, sales, insights.getGuests);
router.get('/costs', protect, owner, insights.getCosts);
router.get('/branches', protect, owner, insights.getBranches);

module.exports = router;
