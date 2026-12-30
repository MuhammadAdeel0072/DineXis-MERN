const express = require('express');
const router = express.Router();
const { overview, ask, decide } = require('../controllers/assistantController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('reports.sales'));
router.route('/').get(overview).post(ask);
router.put('/:id/suggestions/:suggestion', decide);

module.exports = router;
