const express = require('express');
const router = express.Router();
const work = require('../controllers/workController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect);

// A person's own page; it stays open to staff on leave.
router.get('/me', work.getMine);
router.post('/me/leave', work.askLeave);
router.post('/me/leave/:id/cancel', work.cancelLeave);
router.put('/me/pin', work.setOwnPin);
router.get('/me/slips/:month/pdf', work.getOwnSlip);

const plan = requirePermission('staff.schedule');
router.route('/roster').get(plan, work.getRoster).post(plan, work.addShift);
router.post('/roster/publish', plan, work.publish);
router.post('/roster/copy', plan, work.copy);
router.route('/roster/:id').put(plan, work.changeShift).delete(plan, work.removeShift);
router.get('/leave', plan, work.listLeave);
router.post('/leave/:id/decide', plan, work.decide);

const clock = requirePermission('clock.use');
router.route('/clock').get(clock, work.getClock).post(clock, work.useClock);

const hours = requirePermission('staff.hours');
router.route('/hours').get(hours, work.getHours).post(hours, work.addHours);
router.put('/hours/:id', hours, work.changeHours);
router.post('/hours/:id/remove', hours, work.removeHours);
router.put('/pins/:staffId', hours, work.setPin);

module.exports = router;
