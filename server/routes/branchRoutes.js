const express = require('express');
const router = express.Router();
const { list, listAll, listMine, add, change, setOrdering, compare } = require('../controllers/branchController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.route('/').get(list).post(protect, requirePermission('owner'), add);
router.get('/all', protect, requirePermission('owner'), listAll);
router.get('/mine', protect, requirePermission('ordering.pause'), listMine);
router.get('/compare', protect, requirePermission('owner'), compare);
router.put('/:id', protect, requirePermission('owner'), change);
router.post('/:id/ordering', protect, requirePermission('ordering.pause'), setOrdering);

module.exports = router;
