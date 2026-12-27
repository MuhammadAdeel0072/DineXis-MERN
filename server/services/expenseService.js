// The only code that records or cancels an expense.
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const DayClose = require('../models/DayClose');
const CashShift = require('../models/CashShift');
const { EXPENSE_CATEGORIES, PAID_FROM } = require('../models/Expense');
const { can } = require('./permissions');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { moneyTime } = require('./numberService');
const { useOwnShift } = require('./shiftService');
const { getSettings } = require('./settingsService');
const { rangeOf, isClosed, openDayAt } = require('./dayService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const PRIVATE = 'Salary'; // only the owner sees salaries
const isOwner = (user) => user.role === 'admin';

/** The expenses this person may see. */
const visibleTo = (user) => {
  if (isOwner(user)) return {};
  return can(user, 'expenses.manage') ? { category: { $ne: PRIVATE } } : { addedBy: user._id, category: { $ne: PRIVATE } };
};
const auditAction = (expense, action) => (expense.category === PRIVATE ? 'expense.salary' : action);

const assertMayRecord = ({ category, paidFrom }, actor) => {
  if (!EXPENSE_CATEGORIES.includes(category)) throw httpError(400, 'Choose what the expense was for');
  if (!PAID_FROM.includes(paidFrom)) throw httpError(400, 'Choose where the money came from');
  if (category === PRIVATE && !isOwner(actor)) throw httpError(403, 'Only the owner records salaries');
  if (paidFrom !== 'drawer' && !can(actor, 'expenses.manage')) throw httpError(403, 'You can only pay from your own drawer');
};

/** When the expense counts: now, or the start of an earlier day still open. */
const dateFor = async (wanted, { now, settings, paidFrom }) => {
  const openDay = await openDayAt(now, settings);
  if (!wanted || wanted === openDay) return { date: now, day: openDay };
  const { start } = await rangeOf(wanted, wanted, settings);
  if (await isClosed(wanted)) throw httpError(409, 'That day is closed. Record it today instead.');
  if (wanted > openDay) throw httpError(400, 'That day has not begun yet');
  if (paidFrom === 'drawer') throw httpError(400, 'Money from a drawer counts on the day it is taken out');
  return { date: start, day: wanted };
};

/** `within(draft)` may check or add something in the same transaction. */
const recordExpense = async (fields, { actor, requestId, day, within }) => {
  assertMayRecord(fields, actor);
  const requestKey = requestId ? `${actor._id}:${requestId}` : undefined;
  const existing = () => (requestKey ? Expense.findOne({ requestKey }) : null);
  const first = await existing();
  if (first) return { expense: first, created: false };
  try {
    const expense = await runInTransaction(async () => {
      const now = await moneyTime();
      const when = await dateFor(day, { now, settings: await getSettings(), paidFrom: fields.paidFrom });
      const draft = new Expense({ ...fields, ...when, addedBy: actor._id, requestKey });
      if (within) await within(draft);
      if (fields.paidFrom === 'drawer') {
        const shift = await useOwnShift(actor);
        shift.movements.push({
          type: 'out', amount: fields.amount, reason: fields.category === PRIVATE ? 'Paid by the owner' : fields.title, at: now, by: actor._id, expense: draft._id,
        });
        await shift.save();
        draft.shift = shift._id;
        draft.branch = shift.branch;
      }
      await draft.save();
      await recordAudit(actor, auditAction(draft, 'expense.recorded'), `Recorded an expense of Rs ${draft.amount}: ${draft.title}`, {
        entity: 'expense', entityId: draft._id, details: { category: draft.category, paidFrom: draft.paidFrom, day: draft.day },
      });
      return draft;
    });
    return { expense, created: true };
  } catch (error) {
    const other = await existing(); // the same tap arrived twice at once
    if (other) return { expense: other, created: false };
    throw error;
  }
};

// Drawer money goes back where it came from while that drawer is still open.
// Once it was counted, only a person knows whether the cash really came back.
const returnCash = async (expense, { actor, now, cashReturned }) => {
  if (expense.paidFrom !== 'drawer') return;
  let shift = await CashShift.findOneAndUpdate({ _id: expense.shift, status: 'open' }, { $inc: { entries: 1 } }, { returnDocument: 'after' });
  if (!shift) {
    if (typeof cashReturned !== 'boolean') throw httpError(400, 'That drawer was already counted. Say whether the cash came back.');
    if (!cashReturned) return;
    shift = await useOwnShift(actor);
  }
  shift.movements.push({ type: 'in', amount: expense.amount, reason: expense.category === PRIVATE ? 'Returned to the owner' : `Cancelled: ${expense.title}`.slice(0, 300), at: now, by: actor._id, expense: expense._id });
  await shift.save();
};

const voidExpense = (id, { actor, reason, cashReturned }) => runInTransaction(async () => {
  const now = await moneyTime();
  const expense = mongoose.isValidObjectId(id) && await Expense.findOne({ $and: [{ _id: id }, visibleTo(actor)] });
  if (!expense) throw httpError(404, 'Expense not found');
  if (expense.voidedAt) throw httpError(409, 'This expense was already cancelled');
  // Loaded late: pay is recorded through this service.
  if (expense.payKind === 'advance' && await require('./payrollService').advanceOwed(expense.payFor) < expense.amount) {
    throw httpError(409, 'This advance was already held back from a pay slip. Reopen that slip first.');
  }
  await returnCash(expense, { actor, now, cashReturned });
  const locked = await DayClose.exists({ start: { $lte: expense.date }, end: { $gt: expense.date } });
  Object.assign(expense, { voidedAt: now, voidCountsAt: locked ? now : expense.date, voidedBy: actor._id, voidReason: reason });
  await expense.save();
  await recordAudit(actor, auditAction(expense, 'expense.cancelled'), `Cancelled an expense of Rs ${expense.amount}: ${expense.title}. ${reason}`, {
    entity: 'expense', entityId: expense._id, details: { day: expense.day },
  });
  return expense;
});

const isIn = (date, range) => (!range?.start || date >= range.start) && (!range?.end || date < range.end);

/** Expenses that count in a period; a cancellation counts as a minus. */
const expenseFigures = async (range) => {
  const when = range && { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) };
  const found = await Expense.find(when ? { $or: [{ date: when }, { voidCountsAt: when }] } : {}).sort({ date: -1 }).lean();
  const entries = [];
  for (const expense of found) {
    const counts = isIn(expense.date, range);
    const cancelled = expense.voidCountsAt && isIn(expense.voidCountsAt, range);
    if (counts && cancelled) continue;
    if (counts) entries.push(expense);
    if (cancelled) entries.push({ ...expense, title: `Cancelled: ${expense.title}`, amount: -expense.amount, date: expense.voidCountsAt });
  }
  const add = (into, key, amount) => { into[key] = round((into[key] || 0) + amount); };
  const byCategory = {}; const byAccount = {}; const salaries = {};
  for (const { category, paidFrom, amount } of entries) {
    // Older expenses do not say where the money came from.
    const account = paidFrom === 'drawer' ? 'cash' : paidFrom || 'other';
    add(byCategory, category, amount);
    add(byAccount, account, amount);
    if (category === PRIVATE) add(salaries, account, amount);
  }
  return { entries, total: round(entries.reduce((sum, e) => sum + e.amount, 0)), byCategory, byAccount, salaries };
};

module.exports = { recordExpense, voidExpense, expenseFigures, visibleTo, PRIVATE, isOwner };
