const express = require('express');
const router = express.Router();
const { createExpense, listExpenses, cancelExpense } = require('../controllers/expenseController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('expenses.record'));

router.route('/').get(listExpenses).post(createExpense);
router.post('/:id/void', requirePermission('expenses.manage'), cancelExpense);

module.exports = router;
