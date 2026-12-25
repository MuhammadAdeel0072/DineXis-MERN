const express = require('express');
const router = express.Router();
const { 
    getAdminStats, 
    getAllUsers, 
    updateUserRole,
    getAllSubscriptions,
    updateSubscriptionStatus
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { onlyAdmin, accountAdmin } = require('../middleware/adminMiddleware');

router.use(protect);

// Account management: also available to an admin on leave.
router.get('/users', accountAdmin, getAllUsers);
router.put('/users/:id/role', accountAdmin, updateUserRole);

router.use(onlyAdmin);

router.get('/stats', getAdminStats);
router.get('/analytics/dashboard', getAdminStats); // Alias for admin dashboard
router.get('/subscriptions', getAllSubscriptions);
router.put('/subscriptions/:id/status', updateSubscriptionStatus);

module.exports = router;
