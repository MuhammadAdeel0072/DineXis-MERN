const express = require('express');
const router = express.Router();
const {
  createReservation,
  getMyReservations,
  getReservations,
  updateReservationStatus,
  archivePastReservations,
} = require('../controllers/reservationController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/archive-past')
  .post(protect, admin, archivePastReservations);

// An admin page opened before the update still sends this. It archives too.
router.route('/outdated')
  .delete(protect, admin, archivePastReservations);

router.route('/')
  .post(protect, createReservation)
  .get(protect, admin, getReservations);

router.route('/my')
  .get(protect, getMyReservations);

router.route('/:id/status')
  .put(protect, admin, updateReservationStatus);

module.exports = router;
