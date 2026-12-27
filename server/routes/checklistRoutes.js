const express = require('express');
const router = express.Router();
const lists = require('../controllers/checklistController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('checklists.use'));

router.route('/').get(lists.getDay).post(requirePermission('owner'), lists.add);
router.post('/:id/items/:itemId/tick', lists.tick);
router.route('/:id').put(requirePermission('owner'), lists.change).delete(requirePermission('owner'), lists.remove);

module.exports = router;
