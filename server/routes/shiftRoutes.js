const express = require('express');
const router = express.Router();
const {
  openShift, getCurrent, addMovement, closeShift, closeForSomeone, explainDifference, approveShift, listShifts, getShift,
} = require('../controllers/shiftController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('pos.use'));

router.route('/').get(listShifts).post(openShift);
router.get('/current', getCurrent);
router.post('/current/movements', addMovement);
router.post('/current/close', closeShift);
router.get('/:id', getShift);
router.post('/:id/reason', explainDifference);
router.post('/:id/close', requirePermission('shifts.manage'), closeForSomeone);
router.post('/:id/approve', requirePermission('shifts.manage'), approveShift);

module.exports = router;
