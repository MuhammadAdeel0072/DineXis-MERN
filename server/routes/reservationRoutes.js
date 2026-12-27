const express = require('express');
const router = express.Router();
const {
  getAvailability,
  createAtDesk,
  cancelReservation,
  setReservationTable,
  createReservation,
  getMyReservations,
  getReservations,
  updateReservationStatus,
  archivePastReservations,
} = require('../controllers/reservationController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const { admin, adminOr } = require('../middleware/adminMiddleware');

router.route('/archive-past')
  .post(protect, admin, archivePastReservations);

// An admin page opened before the update still sends this. It archives too.
router.route('/outdated')
  .delete(protect, admin, archivePastReservations);

router.route('/')
  .post(protect, createReservation)
  .get(protect, adminOr('reservations.manage'), getReservations);

router.get('/availability', protect, getAvailability);
router.post('/desk', protect, requirePermission('reservations.manage'), createAtDesk);

router.route('/my')
  .get(protect, getMyReservations);

router.route('/:id/status')
  .put(protect, adminOr('reservations.manage'), updateReservationStatus);

router.put('/:id/table', protect, requirePermission('reservations.manage'), setReservationTable);
router.post('/:id/cancel', protect, cancelReservation);

module.exports = router;
