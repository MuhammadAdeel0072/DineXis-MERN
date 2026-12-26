const asyncHandler = require('express-async-handler');
const Reservation = require('../models/Reservation');
const { emitEvent } = require('../services/socketService');
const { getSettings } = require('../services/settingsService');
const { businessDate } = require('../services/businessDay');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');

// Today at the restaurant, whatever time zone the server runs in. A booked
// day is stored as midnight UTC, so the two can be compared.
const todayAtRestaurant = async () => {
  const { timezone } = await getSettings();
  return new Date(businessDate(new Date(), { timezone, businessDayStartHour: 0 }));
};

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

  const today = await todayAtRestaurant();
  const maxDate = new Date(today.getTime() + 8 * 24 * 3600 * 1000 - 1); // the end of the seventh day from today
  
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
//          `archived=true` gives those that were put away
// @route   GET /api/reservations
// @access  Private/Admin
const getReservations = asyncHandler(async (req, res) => {
  const reservations = await Reservation.find({ archivedAt: req.query.archived === 'true' ? { $ne: null } : null }).populate('user', 'firstName lastName').sort({ reservationDate: -1 }).lean();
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
  const reservation = await runInTransaction(async () => {
    const loaded = await Reservation.findById(req.params.id);
    if (!loaded) throw httpError(404, 'Reservation not found');
    if (loaded.archivedAt) throw httpError(409, 'This reservation is archived and can no longer be changed');
    const changes = [];
    for (const [field, value] of [['status', status], ['paymentStatus', paymentStatus]]) {
      if (value === undefined || value === loaded[field]) continue;
      changes.push(`${field === 'status' ? 'status' : 'advance payment'} from ${loaded[field]} to ${value}`);
      loaded[field] = value;
    }
    if (!changes.length) return loaded;
    await loaded.save();
    await recordAudit(req.user, 'reservation.changed', `Reservation for ${loaded.reservationDate.toISOString().slice(0, 10)}: ${changes.join(', ')}`, {
      entity: 'reservation', entityId: loaded._id,
    });
    return loaded;
  });

  // Notify user and admin
  emitEvent(null, 'reservationUpdated', reservation);
  emitEvent(reservation.user.toString(), 'reservationStatusUpdate', {
    id: reservation._id,
    status: reservation.status
  });
  emitEvent(null, 'adminAction', { type: 'reservationUpdate', id: reservation._id, status: reservation.status });

  res.json(reservation);
});

// @desc    Put reservations before today away. Nothing is deleted.
// @route   POST /api/reservations/archive-past
// @access  Private/Admin
const archivePastReservations = asyncHandler(async (req, res) => {
  const today = await todayAtRestaurant();
  const archived = await runInTransaction(async () => {
    const { modifiedCount } = await Reservation.updateMany(
      { reservationDate: { $lt: today }, archivedAt: null },
      { $set: { archivedAt: new Date(), archivedBy: req.user._id } }
    );
    if (modifiedCount) {
      await recordAudit(req.user, 'reservation.archived', `Archived ${modifiedCount} reservations from before ${today.toISOString().slice(0, 10)}`, { entity: 'reservation' });
    }
    return modifiedCount;
  });

  res.json({ archived, message: `Archived ${archived} past ${archived === 1 ? 'reservation' : 'reservations'}` });
});

module.exports = {
  createReservation,
  getMyReservations,
  getReservations,
  updateReservationStatus,
  archivePastReservations
};
