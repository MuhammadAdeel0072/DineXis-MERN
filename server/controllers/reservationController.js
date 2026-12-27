const asyncHandler = require('express-async-handler');
const Reservation = require('../models/Reservation');
const { emitEvent } = require('../services/socketService');
const { getSettings } = require('../services/settingsService');
const reservations = require('../services/reservationService');
const { STATES } = require('../services/reservationRules');
const { cleanText } = require('../services/orderService');
const { mayDo } = require('../middleware/authMiddleware');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');
const { inBranch, currentBranch } = require('../services/branchScope');
const { readBranch, hasBranches } = require('../services/branchService');

// Staff book for their own branch; guests and the owner say which one.
const atBranch = async (branchId, work) => {
  if (currentBranch() !== undefined) return work();
  if (!branchId && await hasBranches()) throw httpError(400, 'Choose a branch');
  return inBranch(await readBranch(branchId), work);
};

const announce = (reservation) => {
  emitEvent(null, 'reservationUpdated', reservation);
  emitEvent(null, 'adminAction', { type: 'reservationUpdate', id: reservation._id, status: reservation.status });
  if (reservation.user) emitEvent(String(reservation.user), 'reservationStatusUpdate', { id: reservation._id, status: reservation.status });
};

const ONLINE_DAYS = 7;
const DESK_DAYS = 365;

// @desc    Whether a time is free, and which other times are
// @route   GET /api/reservations/availability?date&time&guests
// @access  Private
const getAvailability = asyncHandler(async (req, res) => {
  const { date, time, guests, branchId } = req.query;
  res.json(await atBranch(branchId, () => reservations.availability({ date, time, guests: Number(guests), daysAhead: mayDo(req, 'reservations.manage') ? DESK_DAYS : ONLINE_DAYS })));
});

// @desc    Create a reservation
// @route   POST /api/reservations
// @access  Private
const createReservation = asyncHandler(async (req, res) => {
  const { reservation, created } = await atBranch(req.body.branchId, () => reservations.createReservation(req.body, req.user, { by: 'online', daysAhead: ONLINE_DAYS }));
  if (created) announce(reservation);
  res.status(created ? 201 : 200).json(reservation);
});

// @desc    Book for a guest who called or came by
// @route   POST /api/reservations/desk
// @access  Private: managers and cashiers
const createAtDesk = asyncHandler(async (req, res) => {
  const { reservation, created } = await atBranch(req.body.branchId, () => reservations.createReservation(req.body, req.user, { by: 'staff', daysAhead: DESK_DAYS }));
  if (created) announce(reservation);
  res.status(created ? 201 : 200).json(reservation);
});

// @desc    Cancel one's own reservation
// @route   POST /api/reservations/:id/cancel {reason}
// @access  Private
const cancelReservation = asyncHandler(async (req, res) => {
  const reservation = await reservations.cancelOwn(req.params.id, cleanText(req.body.reason, 300), req.user);
  announce(reservation);
  res.json(reservation);
});

// @desc    Give a reservation another table
// @route   PUT /api/reservations/:id/table {tableId}
// @access  Private: managers and cashiers
const setReservationTable = asyncHandler(async (req, res) => {
  const reservation = await reservations.chooseTable(req.params.id, req.body.tableId, req.user);
  announce(reservation);
  res.json(reservation);
});

// @desc    Get my reservations
// @route   GET /api/reservations/my
// @access  Private
const getMyReservations = asyncHandler(async (req, res) => {
  res.json(await Reservation.find({ user: req.user._id }).sort({ reservationDate: -1 }).lean());
});

const readDay = (value) => {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw httpError(400, 'Dates must look like 2026-01-31');
  return date;
};

// @desc    Get reservations: ?from&to (days) &status &search
//          `archived=true` gives those that were put away, to an admin
// @route   GET /api/reservations
// @access  Private: managers and cashiers
const getReservations = asyncHandler(async (req, res) => {
  const { from, to, status, archived } = req.query;
  if (archived === 'true' && req.user.role !== 'admin') throw httpError(403, 'Only the owner reads the archive');
  const filter = { archivedAt: archived === 'true' ? { $ne: null } : null };
  if (from || to) filter.reservationDate = { ...(from && { $gte: readDay(from) }), ...(to && { $lte: readDay(to) }) };
  if (status) filter.status = { $in: String(status).split(',').filter((s) => STATES.includes(s)) };
  const list = await Reservation.find(filter).populate('user', 'firstName lastName').sort({ reservationDate: -1, reservationTime: 1 }).lean();
  const search = cleanText(req.query.search, 100).toLowerCase();
  res.json(!search ? list : list.filter((r) => [r.guestName, r.user?.firstName, r.user?.lastName, r.phone].join(' ').toLowerCase().includes(search)));
});

// @desc    Update reservation status, or whether the advance was received
// @route   PUT /api/reservations/:id/status {status, paymentStatus, reason}
// @access  Private: managers and cashiers
const updateReservationStatus = asyncHandler(async (req, res) => {
  const { status, paymentStatus } = req.body;
  if (status !== undefined && !STATES.includes(status)) throw httpError(400, 'Invalid reservation status');
  if (paymentStatus !== undefined && !['Pending', 'Paid'].includes(paymentStatus)) throw httpError(400, 'Invalid payment status');
  if (status === undefined && paymentStatus === undefined) throw httpError(400, 'Nothing to update');
  if (paymentStatus !== undefined && !mayDo(req, 'payments.verify')) throw httpError(403, 'Your role does not allow this');
  const reservation = await reservations.changeReservation(req.params.id, { status, paymentStatus, note: cleanText(req.body.reason, 300) }, req.user);
  announce(reservation);
  res.json(reservation);
});

// @desc    Put reservations before today away. Nothing is deleted.
// @route   POST /api/reservations/archive-past
// @access  Private/Admin
const archivePastReservations = asyncHandler(async (req, res) => {
  const today = new Date(reservations.today(await getSettings()));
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
  getAvailability,
  createAtDesk,
  cancelReservation,
  setReservationTable,
  createReservation,
  getMyReservations,
  getReservations,
  updateReservationStatus,
  archivePastReservations
};
