// Cash drawers. Functions here run inside the caller's transaction.
const CashShift = require('../models/CashShift');
const Payment = require('../models/Payment');
const RiderSettlement = require('../models/RiderSettlement');
const { httpError } = require('./httpError');
const { round } = require('./money');

const NO_SHIFT = 'Open your cash shift first';

const use = (filter) => CashShift.findOneAndUpdate(
  { ...filter, status: 'open' }, { $inc: { entries: 1 } }, { returnDocument: 'after' }
);

/** This person's open drawer, marked as used. Without one they cannot handle cash. */
const useOwnShift = async (actor) => {
  const shift = await use({ cashier: actor._id });
  if (!shift) throw httpError(409, NO_SHIFT);
  return shift;
};

/**
 * The drawer for cash taken while running orders. An owner without an open
 * shift may still do it; the payment then shows who took it, but no drawer.
 */
const drawerFor = async (actor) => {
  const shift = await use({ cashier: actor._id });
  if (!shift && actor.role !== 'admin') throw httpError(409, NO_SHIFT);
  return shift?._id;
};

/** The drawer a cash refund is paid from: the one named, or the person's own. */
const drawerForRefund = async (actor, shiftId) => {
  if (!shiftId) return drawerFor(actor);
  const shift = await use({ _id: shiftId });
  if (!shift) throw httpError(409, 'That cash shift is no longer open');
  return shift._id;
};

/** What should be in the drawer now, and how it got there. */
const drawerTotals = async (shift) => {
  const [payments, refunded, settled] = [
    await Payment.find({ shift: shift._id, method: 'cash' }).select('amount').lean(),
    await Payment.find({ 'refunds.shift': shift._id }).select('refunds').lean(),
    await RiderSettlement.find({ shift: shift._id }).select('receivedCash').lean(),
  ];
  const sum = (list) => round(list.reduce((total, amount) => total + amount, 0));
  const totals = {
    cashSales: sum(payments.map((p) => p.amount)),
    settlements: sum(settled.map((s) => s.receivedCash)),
    paidIn: sum(shift.movements.filter((m) => m.type === 'in').map((m) => m.amount)),
    paidOut: sum(shift.movements.filter((m) => m.type === 'out').map((m) => m.amount)),
    cashRefunds: sum(refunded.flatMap((p) => p.refunds).filter((r) => String(r.shift) === String(shift._id)).map((r) => r.amount)),
  };
  const expectedCash = round(
    shift.openingFloat + totals.cashSales + totals.settlements + totals.paidIn - totals.paidOut - totals.cashRefunds
  );
  return { totals, expectedCash };
};

module.exports = { useOwnShift, drawerFor, drawerForRefund, drawerTotals };
