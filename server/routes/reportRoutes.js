const express = require('express');
const router = express.Router();
const { 
    getSalesReport, 
    getStaffReport, 
    getInventoryReport, 
    getFinancialReport, 
    getDailyClosingReport,
    exportReport
} = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');
const { onlyAdmin, adminOr } = require('../middleware/adminMiddleware');

router.use(protect);

// Managers see sales and stock. Profit, expenses and salaries stay with the owner.
const sales = adminOr('reports.sales');
router.get('/sales', sales, getSalesReport);
router.get('/inventory', sales, getInventoryReport);
router.get('/export/:type/:format', (req, res, next) => (
    ['sales', 'inventory'].includes(req.params.type) ? sales : onlyAdmin)(req, res, next), exportReport);

router.use(onlyAdmin);
router.get('/staff', getStaffReport);
router.get('/finance', getFinancialReport);
router.get('/daily-closing', getDailyClosingReport);

module.exports = router;
