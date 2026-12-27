const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const CashShift = require('../models/CashShift');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const RiderSettlement = require('../models/RiderSettlement');
const { mayDo } = require('../middleware/authMiddleware');
const { useOwnShift, drawerTotals } = require('../services/shiftService');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { sameId, cleanText } = require('../services/orderService');
const { httpError } = require('../services/httpError');
const { readAmount, round } = require('../services/money');
const { moneyTime } = require('../services/numberService');

const readReason = (value) => {
  const reason = cleanText(value, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  return reason;
};
const mine = (req) => ({ cashier: req.user._id });

// @desc    Open my cash drawer with the cash that is in it
// @route   POST /api/shifts
const openShift = asyncHandler(async (req, res) => {
  const openingFloat = readAmount(req.body.openingFloat, 'Count the cash in the drawer and enter it', { zero: true });
  try {
    const shift = await runInTransaction(async () => {
      const [opened] = await CashShift.create([{ ...mine(req), openingFloat, openedAt: await moneyTime() }]);
      return opened;
    });
    res.status(201).json(shift);
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'You already have an open cash shift');
    throw error;
  }
});

// @desc    My open shift. It never says how much cash is expected: the
//          drawer is counted first.
// @route   GET /api/shifts/current
const getCurrent = asyncHandler(async (req, res) => {
  const shift = await CashShift.findOne({ ...mine(req), status: 'open' }).select('-entries').lean();
  // Closed with a difference I have not explained yet.
  const toExplain = await CashShift.findOne({ ...mine(req), status: 'review', reason: null }).select('-entries').lean();
  const unpaidOrders = await Order.countDocuments({ source: 'counter', isPaid: false, status: { $nin: ['CANCELLED', 'DELIVERED'] } });
  if (shift) delete shift.totals;
  res.json({ shift, toExplain, unpaidOrders });
});

// @desc    Cash added to or taken from the drawer for something else
// @route   POST /api/shifts/current/movements {type: in|out, amount, reason}
const addMovement = asyncHandler(async (req, res) => {
  const { type } = req.body;
  if (!['in', 'out'].includes(type)) throw httpError(400, 'Choose cash added or cash taken out');
  const amount = readAmount(req.body.amount, 'Enter the amount');
  const reason = readReason(req.body.reason);
  const shift = await runInTransaction(async () => {
    const open = await useOwnShift(req.user);
    open.movements.push({ type, amount, reason, at: new Date(), by: req.user._id });
    await open.save();
    return open;
  });
  res.status(201).json({ movements: shift.movements });
});

const countDrawer = async (open, { countedCash, actor }) => {
  const { totals, expectedCash } = await drawerTotals(open);
  const difference = round(countedCash - expectedCash);
  Object.assign(open, {
    countedCash, expectedCash, difference, totals, closedAt: new Date(), status: difference === 0 ? 'closed' : 'review',
  });
  await open.save();
  await recordAudit(actor, 'shift.closed', `Closed ${open.closedBy ? 'someone else\'s' : 'a'} cash shift: counted Rs ${countedCash}, expected Rs ${expectedCash}`, {
    entity: 'shift', entityId: open._id, details: { difference },
  });
};

// @desc    Close my shift with the cash I counted. The count is final.
// @route   POST /api/shifts/current/close {countedCash}
const closeShift = asyncHandler(async (req, res) => {
  const countedCash = readAmount(req.body.countedCash, 'Count the cash in the drawer and enter it', { zero: true });
  const shift = await runInTransaction(async () => {
    const open = await useOwnShift(req.user);
    await countDrawer(open, { countedCash, actor: req.user });
    return open;
  });
  res.json(shift);
});

// @desc    Count the drawer of someone who left without closing it
// @route   POST /api/shifts/:id/close {countedCash, reason}
const closeForSomeone = asyncHandler(async (req, res) => {
  const countedCash = readAmount(req.body.countedCash, 'Count the cash in the drawer and enter it', { zero: true });
  const reason = readReason(req.body.reason);
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Cash shift not found');
  const shift = await runInTransaction(async () => {
    const found = await CashShift.findById(req.params.id);
    if (!found) throw httpError(404, 'Cash shift not found');
    if (sameId(found.cashier, req.user._id)) throw httpError(409, 'This is your own shift. Close it with your own count.');
    if (found.status !== 'open') throw httpError(409, 'This shift is already closed');
    found.entries += 1;
    Object.assign(found, { closedBy: req.user._id, reason });
    await countDrawer(found, { countedCash, actor: req.user });
    return found;
  });
  res.json(shift);
});

// @desc    Explain a difference in my own shift
// @route   POST /api/shifts/:id/reason
const explainDifference = asyncHandler(async (req, res) => {
  const reason = readReason(req.body.reason);
  const shift = await CashShift.findOneAndUpdate(
    { _id: req.params.id, ...mine(req), status: 'review' }, { $set: { reason } }, { returnDocument: 'after' }
  );
  if (!shift) throw httpError(404, 'Cash shift not found');
  res.json(shift);
});

// @desc    Accept a difference. Never by the person whose drawer it was.
// @route   POST /api/shifts/:id/approve {note}
const approveShift = asyncHandler(async (req, res) => {
  const note = cleanText(req.body.note, 300);
  const shift = await runInTransaction(async () => {
    const found = await CashShift.findById(req.params.id);
    if (!found) throw httpError(404, 'Cash shift not found');
    if (sameId(found.cashier, req.user._id)) throw httpError(403, 'Someone else must approve your own cash difference');
    if (sameId(found.closedBy, req.user._id)) throw httpError(403, 'You counted this drawer. Someone else must approve the difference.');
    if (found.status !== 'review') throw httpError(409, 'This shift does not need approval');
    if (!found.reason) throw httpError(409, 'The cashier has not explained the difference yet');
    Object.assign(found, { status: 'closed', approvedBy: req.user._id, approvedAt: new Date(), approvalNote: note || undefined });
    await found.save();
    await recordAudit(req.user, 'shift.approved', `Approved a cash difference of Rs ${found.difference}: ${found.reason}`, {
      entity: 'shift', entityId: found._id, details: { note },
    });
    return found;
  });
  res.json(shift);
});

// Nobody sees the running totals of their own open drawer.
const withTotals = async (req, shift) => {
  if (shift.status !== 'open') return shift;
  const { totals, entries, ...rest } = shift;
  if (sameId(shift.cashier._id, req.user._id)) return rest;
  return { ...rest, ...(await drawerTotals(shift)) };
};

// @desc    Cash shifts, newest first: my own, or everyone's for a manager
// @route   GET /api/shifts?status&page&limit
const listShifts = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const filter = mayDo(req, 'shifts.manage') ? {} : mine(req);
  if (['open', 'review', 'closed'].includes(req.query.status)) filter.status = req.query.status;
  const shifts = await CashShift.find(filter).sort({ openedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
    .populate('cashier approvedBy closedBy', 'firstName lastName').lean();
  const total = await CashShift.countDocuments(filter);
  res.json({
    shifts: await Promise.all(shifts.map((shift) => withTotals(req, shift))), page, pages: Math.max(1, Math.ceil(total / limit)), total,
  });
});

// @desc    One shift with every cash payment in it
// @route   GET /api/shifts/:id
const getShift = asyncHandler(async (req, res) => {
  const filter = mayDo(req, 'shifts.manage') ? {} : mine(req);
  const shift = mongoose.isValidObjectId(req.params.id) && await CashShift.findOne({ _id: req.params.id, ...filter })
    .populate('cashier approvedBy closedBy', 'firstName lastName').lean();
  if (!shift) throw httpError(404, 'Cash shift not found');
  const payments = await Payment.find({ $or: [{ shift: shift._id }, { 'refunds.shift': shift._id }] })
    .sort({ _id: 1 }).populate('order', 'orderNumber receiptNumber').select('order method amount paidAt shift refunds').lean();
  const settlements = await RiderSettlement.find({ shift: shift._id }).sort({ _id: 1 })
    .populate('rider', 'firstName lastName').select('rider receivedCash difference createdAt').lean();
  res.json({
    shift: await withTotals(req, shift),
    settlements,
    payments: payments.filter((p) => sameId(p.shift, shift._id)).map(({ refunds, ...p }) => p),
    refunds: payments.flatMap((p) => p.refunds.filter((r) => sameId(r.shift, shift._id)).map((r) => ({ ...r, order: p.order }))),
  });
});

module.exports = { openShift, getCurrent, addMovement, closeShift, closeForSomeone, explainDifference, approveShift, listShifts, getShift };
