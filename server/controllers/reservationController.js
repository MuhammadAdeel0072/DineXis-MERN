const asyncHandler = require('express-async-handler');
const Reservation = require('../models/Reservation');
const { emitEvent } = require('../services/socketService');

// @desc    Create a reservation
// @route   POST /api/reservations
// @access  Private
const createReservation = asyncHandler(async (req, res) => {
  const { 
    reservationDate, 
    reservationTime, 
    numberOfGuests, 
    specialRequests, 
    occasion, 
    phone, 
    paymentMethod,
    paymentReference 
  } = req.body;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const maxDate = new Date();
  maxDate.setDate(today.getDate() + 7);
  
  const resDate = new Date(reservationDate);

  if (Number.isNaN(resDate.getTime()) || !reservationTime
      || !Number.isFinite(Number(numberOfGuests)) || Number(numberOfGuests) < 1 || Number(numberOfGuests) > 50) {
    res.status(400);
    throw new Error('Valid reservation date, time and guest count (1-50) are required');
  }

  if (resDate < today) {
    res.status(400);
    throw new Error('You cannot book for a past date');
  }

  if (resDate > maxDate) {
    res.status(400);
    throw new Error('You can only book for the next 7 days');
  }
  if (typeof phone !== 'string' || !phone.trim()) {
    res.status(400);
    throw new Error('Phone number is required');
  }
  if (paymentMethod !== undefined
      && !['EasyPaisa', 'JazzCash', 'Bank Transfer'].includes(paymentMethod)) {
    res.status(400);
    throw new Error('Invalid payment method');
  }

  const reservation = new Reservation({
    user: req.user._id,
    reservationDate,
    reservationTime,
    numberOfGuests,
    specialRequests,
    occasion,
    phone,
    paymentMethod,
    paymentReference: typeof paymentReference === 'string'
      ? paymentReference.trim().slice(0, 200) : undefined,
    // A client-supplied reference is not proof of payment; an admin marks
    // it Paid via PUT /:id/status after verifying the transfer.
    paymentStatus: 'Pending',
    status: 'Pending',
    advanceAmount: 1000
  });

  const createdReservation = await reservation.save();
  
  // Notify admin of new reservation
  emitEvent(null, 'reservationUpdated', createdReservation);
  emitEvent(null, 'adminAction', { type: 'reservationUpdate' });

  res.status(201).json(createdReservation);
});

// @desc    Get my reservations
// @route   GET /api/reservations/my
// @access  Private
const getMyReservations = asyncHandler(async (req, res) => {
  const reservations = await Reservation.find({ user: req.user._id }).sort({ reservationDate: -1 }).lean();
  res.json(reservations);
});

// @desc    Get all reservations
// @route   GET /api/reservations
// @access  Private/Staff
const getReservations = asyncHandler(async (req, res) => {
  const reservations = await Reservation.find({}).populate('user', 'firstName lastName').sort({ reservationDate: -1 }).lean();
  res.json(reservations);
});

// @desc    Update reservation status
// @route   PUT /api/reservations/:id/status
// @access  Private/Staff
const updateReservationStatus = asyncHandler(async (req, res) => {
  const { status, paymentStatus } = req.body;
  if (status !== undefined && !['Pending', 'Confirmed', 'Cancelled', 'Completed'].includes(status)) {
    res.status(400);
    throw new Error('Invalid reservation status');
  }
  if (paymentStatus !== undefined && !['Pending', 'Paid'].includes(paymentStatus)) {
    res.status(400);
    throw new Error('Invalid payment status');
  }
  if (status === undefined && paymentStatus === undefined) {
    res.status(400);
    throw new Error('Nothing to update');
  }
  const reservation = await Reservation.findById(req.params.id);

  if (reservation) {
    if (status !== undefined) reservation.status = status;
    if (paymentStatus !== undefined) reservation.paymentStatus = paymentStatus;
    const updatedReservation = await reservation.save();

    // Notify user and admin
    emitEvent(null, 'reservationUpdated', updatedReservation);
    emitEvent(reservation.user.toString(), 'reservationStatusUpdate', {
      id: reservation._id,
      status: reservation.status
    });
    emitEvent(null, 'adminAction', { type: 'reservationUpdate', id: reservation._id, status: reservation.status });

    res.json(updatedReservation);
  } else {
    res.status(404);
    throw new Error('Reservation not found');
  }
});

// @desc    Clear outdated reservations
// @route   DELETE /api/reservations/outdated
// @access  Private/Staff
const clearOutdatedReservations = asyncHandler(async (req, res) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Find and remove all reservations where date is before today
  const result = await Reservation.deleteMany({
    reservationDate: { $lt: today }
  });

  res.json({ message: `Cleared ${result.deletedCount} outdated reservations` });
});

module.exports = {
  createReservation,
  getMyReservations,
  getReservations,
  updateReservationStatus,
  clearOutdatedReservations
};
