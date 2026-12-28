const express = require('express');
const router = express.Router();
const c = require('../controllers/loyaltyController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

const owner = [protect, requirePermission('owner')];

router.get('/me', protect, c.mine);
router.post('/join', protect, c.join);
router.route('/program').get(owner, c.program).put(owner, c.change);
router.get('/customers/:id', owner, c.customer);
router.post('/customers/:id/adjust', owner, c.adjust);

module.exports = router;
