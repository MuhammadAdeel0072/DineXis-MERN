// The day's money in one place: figures, what still needs attention, matching
// accounts with their statements, and closing the day.
const mongoose = require('mongoose');
const Order = require('../models/Order');
const User = require('../models/User');
const Payment = require('../models/Payment');
const CashShift = require('../models/CashShift');
const RiderSettlement = require('../models/RiderSettlement');
const AccountMatch = require('../models/AccountMatch');
const DayClose = require('../models/DayClose');
const { moneyMoved, summarise, salesFigures } = require('./salesService');
const { expenseFigures, isOwner, PRIVATE } = require('./expenseService');
const { rangeOf, isClosed, openDayAt } = require('./dayService');
const { businessDate, dayStart, addDays } = require('./businessDay');
const { getSettings } = require('./settingsService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { moneyTime } = require('./numberService');
const { HELD } = require('./riderService');
const { paymentsInQueue, queueTotals } = require('./paymentQueueService');
const { ORDER_QUEUES, TRANSFERS, ONLINE } = require('./paymentRules');
const { httpError } = require('./httpError');
const { round } = require('./money');
const { isOnePart } = require('./branchService');
const { planDay } = require('./accountingService');

// Nothing here runs queries in parallel, so all of it can run in a transaction.

const during = ({ start, end }) => ({ $gte: start, $lt: end });
const sum = (list, pick) => round(list.reduce((total, item) => total + (pick(item) || 0), 0));
const name = (user) => (user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Unknown' : 'Unknown');

const accountRows = (sales, expenses) => {
  const order = ['cash', ...TRANSFERS, ONLINE, 'other_cash', 'other'];
  const names = new Set(['cash', ...Object.keys(sales.byAccount), ...Object.keys(expenses.byAccount)]);
  return order.filter((account) => names.has(account)).map((account) => {
    const { payments = 0, received = 0, refunds = 0 } = sales.byAccount[account] || {};
    const spent = expenses.byAccount[account] || 0;
    return { account, payments, received, refunds, expenses: spent, net: round(received - refunds - spent) };
  });
};

/** Where the day's cash went, and what each drawer said when it was counted. */
const cashFigures = async (range, paid) => {
  const cash = paid.filter((p) => p.method === 'cash');
  const loose = cash.filter((p) => p.payment && !p.payment.shift && !p.payment.settlement && p.payment.collectedBy);
  // An owner may take cash without a drawer; that is not a rider's debt.
  const holders = await User.find({ _id: { $in: loose.map((p) => p.payment.collectedBy) }, role: { $ne: 'admin' } }).select('_id').lean();
  const riders = new Set(holders.map((u) => String(u._id)));
  const received = sum(cash, (p) => p.amount);
  const inDrawers = sum(cash.filter((p) => p.payment?.shift), (p) => p.amount);
  const fromRiders = sum(cash.filter((p) => p.payment?.settlement), (p) => p.amount);
  const withRiders = sum(loose.filter((p) => riders.has(String(p.payment.collectedBy))), (p) => p.amount);

  const shifts = await CashShift.find({ openedAt: during(range) }).sort({ openedAt: 1 }).populate('cashier approvedBy', 'firstName lastName').lean();
  const drawers = shifts.map((s) => ({
    _id: String(s._id), cashier: name(s.cashier), status: s.status, openedAt: s.openedAt, closedAt: s.closedAt, openingFloat: s.openingFloat,
    // An open drawer shows no expected cash: it is counted first.
    ...(s.status !== 'open' && {
      totals: s.totals, expected: s.expectedCash, counted: s.countedCash, difference: s.difference, reason: s.reason, approvedBy: s.approvedBy && name(s.approvedBy),
    }),
  }));
  const settlements = await RiderSettlement.find({ createdAt: during(range) }).sort({ _id: 1 }).populate('rider', 'firstName lastName').lean();
  const counted = drawers.filter((d) => d.status !== 'open');
  const drawerDifference = sum(counted, (d) => d.difference);
  const riderDifference = sum(settlements, (s) => s.difference);
  return {
    received, inDrawers, fromRiders, withRiders, noDrawer: round(received - inDrawers - fromRiders - withRiders),
    drawers,
    settlements: settlements.map((s) => ({ rider: name(s.rider), expected: s.expectedCash, received: s.receivedCash, difference: s.difference, reason: s.reason, status: s.status })),
    expected: sum(counted, (d) => d.expected),
    counted: sum(counted, (d) => d.counted),
    drawerDifference, riderDifference, difference: round(drawerDifference + riderDifference),
    // Taken out for something that was not recorded as an expense.
    takenOut: shifts.flatMap((s) => s.movements.filter((m) => m.type === 'out' && !m.expense)
      .map((m) => ({ cashier: name(s.cashier), amount: m.amount, reason: m.reason }))),
  };
};

/** Everything about a day's money. `forViewer` hides what is the owner's. */
const dayFigures = async (range) => {
  const moved = await moneyMoved(range);
  const sales = summarise(moved);
  const expenses = await expenseFigures(range);
  const placed = { createdAt: during(range), isSubscriptionOrder: { $ne: true }, mergedInto: null };
  return {
    sales: { received: sales.received, tax: sales.tax, refunds: sales.refunds, net: sales.net, payments: sales.paidOrders },
    accounts: accountRows(sales, expenses),
    expenses: { total: expenses.total, byCategory: expenses.byCategory },
    salaries: expenses.salaries, // by account
    cash: await cashFigures(range, moved.paid),
    orders: { placed: await Order.countDocuments(placed), cancelled: await Order.countDocuments({ ...placed, status: 'CANCELLED' }) },
    profit: { result: round(sales.net - expenses.total) },
  };
};

/** Managers do not see salaries, profit, or totals that would reveal them. */
const forViewer = (figures, user) => {
  const { salaries, ...rest } = figures;
  if (isOwner(user)) return rest;
  const { profit, ...shared } = rest;
  const { [PRIVATE]: hidden = 0, ...byCategory } = figures.expenses.byCategory;
  return {
    ...shared,
    expenses: { total: round(figures.expenses.total - hidden), byCategory },
    accounts: figures.accounts.map((row) => (salaries[row.account]
      ? { ...row, expenses: round(row.expenses - salaries[row.account]), net: round(row.net + salaries[row.account]), ownerOnly: true } : row)),
  };
};

// --- What still needs attention ---

const LABELS = {
  open_shifts: 'Cash shifts still open',
  shift_differences: 'Drawer differences not approved',
  rider_differences: 'Rider cash differences not approved',
  account_differences: 'Account differences not approved',
  accounts_unmatched: 'Accounts not compared with their statement',
  transfers_unchecked: 'Transfers nobody has checked',
  rider_cash: 'Cash still with riders',
  no_drawer: 'Cash taken without a drawer',
  refunds_due: 'Payments of cancelled orders to give back',
  open_tables: 'Tables with an open bill',
  unfinished_orders: 'Orders not finished',
};

const isCurrent = (match, row) => match.expectedIn === row.received && match.expectedOut === round(row.refunds + row.expenses);
const moved = (row) => TRANSFERS.includes(row.account) && Boolean(row.payments || row.refunds || row.expenses);

const findChecks = async (day, { end }, figures, matches, actor) => {
  const checks = [];
  const add = (key, count, amount, mustFix = false) => { if (count) checks.push({ key, label: LABELS[key], count, ...(amount !== undefined && { amount }), mustFix }); };
  const total = async (Model, filter, field) => {
    const rows = await Model.find(filter).select(field).lean();
    return [rows.length, sum(rows, (r) => r[field])];
  };
  const waiting = async (queue) => {
    const orders = await Order.find({ ...ORDER_QUEUES[queue], createdAt: { $lt: end } }).select('paymentMethod totalPrice refundedAmount').lean();
    const { count, amount } = queueTotals(await paymentsInQueue(orders, queue));
    return [count, amount];
  };
  // An owner may be the only one who can approve, so they may leave it open.
  const strict = !isOwner(actor);
  add('open_shifts', await CashShift.countDocuments({ status: 'open', openedAt: { $lt: end } }), undefined, true);
  add('shift_differences', ...await total(CashShift, { status: 'review', openedAt: { $lt: end } }, 'difference'), strict);
  add('rider_differences', ...await total(RiderSettlement, { status: 'review', createdAt: { $lt: end } }, 'difference'), strict);
  add('account_differences', ...await total(AccountMatch, { status: 'review', day: { $lte: day } }, 'difference'), strict);
  add('accounts_unmatched', figures.accounts.filter((row) => moved(row) && !matches.some((m) => m.account === row.account && isCurrent(m, row))).length);
  add('transfers_unchecked', ...await waiting('pending'));
  const held = await Payment.find({ ...HELD, paidAt: { $lt: end }, collectedBy: { $exists: true } }).populate('collectedBy', 'role').select('amount collectedBy').lean();
  const withRiders = held.filter((p) => p.collectedBy?.role !== 'admin');
  add('rider_cash', withRiders.length, sum(withRiders, (p) => p.amount));
  add('no_drawer', figures.cash.noDrawer > 0 ? 1 : 0, figures.cash.noDrawer);
  add('refunds_due', ...await waiting('refund_due'));
  const unfinished = { status: { $nin: ['DELIVERED', 'CANCELLED', 'SCHEDULED'] }, isSubscriptionOrder: { $ne: true }, createdAt: { $lt: end } };
  add('open_tables', ...await total(Order, { ...unfinished, table: { $exists: true } }, 'totalPrice'));
  add('unfinished_orders', ...await total(Order, { ...unfinished, table: { $exists: false } }, 'totalPrice'));
  return checks;
};

const currentMatches = (day) => AccountMatch.find({ day, status: { $ne: 'replaced' } }).sort({ account: 1 })
  .populate('by approvedBy', 'firstName lastName').lean();

/** Days since the first closing that nobody closed, up to two months back. */
const daysNotClosed = async (today) => {
  const closed = await DayClose.find({ day: { $lt: today } }).sort({ day: 1 }).select('day').lean();
  if (!closed.length) return [];
  const known = new Set(closed.map((c) => c.day));
  const missing = [];
  const earliest = addDays(today, -60);
  for (let day = closed[0].day > earliest ? closed[0].day : earliest; day < today; day = addDays(day, 1)) if (!known.has(day)) missing.push(day);
  return missing;
};

// Whether today's records still give the figures that were locked.
const stillMatches = async (closing) => {
  const now = await dayFigures({ start: closing.start, end: closing.end });
  // Sorted, because records may come back in another order.
  const sorted = (value) => (value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value);
  const locked = ({ sales, accounts, expenses }) => JSON.stringify([sales, accounts, expenses].map((part) => (Array.isArray(part) ? part.map(sorted) : sorted(part))));
  return locked(now) === locked(closing.figures);
};

const closingFor = (closing, user) => ({ ...closing, status: 'closed', figures: forViewer(closing.figures, user) });

// A day is closed, and accounts are matched, for all branches together.
const needWhole = async () => {
  if (await isOnePart()) throw httpError(403, 'This is done for all branches together, by the owner');
};

const viewDay = async (wanted, user) => {
  const settings = await getSettings();
  const now = new Date();
  const today = businessDate(now, settings);
  const openDay = await openDayAt(now, settings);
  const day = wanted === 'today' ? today : wanted;
  dayStart(day, settings);
  if (await isOnePart()) {
    const range = await rangeOf(day, day, settings);
    const figures = await dayFigures(range);
    const checks = (await findChecks(day, range, figures, [], user)).filter((c) => !['accounts_unmatched', 'account_differences'].includes(c.key));
    return { day, today, openDay, notClosed: [], onePart: true, start: range.start, end: range.end, matches: [], checks, figures: forViewer(figures, user), closing: null };
  }
  const shared = { day, today, openDay, notClosed: await daysNotClosed(today) };
  const matches = await currentMatches(day);
  const closing = await DayClose.findOne({ day }).lean();
  if (closing) {
    return {
      ...shared, start: closing.start, end: closing.end, matches, checks: [], figures: forViewer(closing.figures, user),
      closing: closingFor(closing, user), stillMatches: await stillMatches(closing),
    };
  }
  const range = await rangeOf(day, day, settings);
  const figures = await dayFigures(range);
  return {
    ...shared, start: range.start, end: range.end, matches: matches.map((m) => {
      const row = figures.accounts.find((a) => a.account === m.account);
      return { ...m, outOfDate: row ? !isCurrent(m, row) : m.expectedIn !== 0 || m.expectedOut !== 0 };
    }),
    checks: await findChecks(day, range, figures, matches, user), figures: forViewer(figures, user), closing: null,
  };
};

// --- Matching a wallet or bank statement ---

const matchAccount = ({ day, account, moneyIn, moneyOut, reason }, actor) => runInTransaction(async () => {
  await needWhole();
  const now = await moneyTime();
  const settings = await getSettings();
  dayStart(day, settings);
  if (await isClosed(day)) throw httpError(409, 'That day is closed');
  if (day > await openDayAt(now, settings)) throw httpError(400, 'That day has not begun yet');
  const figures = await dayFigures(await rangeOf(day, day, settings));
  if (figures.salaries[account] && !isOwner(actor)) throw httpError(403, 'Only the owner can compare this account today');
  const row = figures.accounts.find((a) => a.account === account) || { received: 0, refunds: 0, expenses: 0 };
  const expected = { in: row.received, out: round(row.refunds + row.expenses) };
  const agrees = moneyIn === expected.in && moneyOut === expected.out;
  if (!agrees && reason.length < 3) {
    throw httpError(400, `Recorded here: Rs ${expected.in} in and Rs ${expected.out} out. Please give a reason for the difference.`);
  }
  await AccountMatch.updateMany({ day, account, status: { $ne: 'replaced' } }, { $set: { status: 'replaced' } });
  const [match] = await AccountMatch.create([{
    day, account, moneyIn, moneyOut, expectedIn: expected.in, expectedOut: expected.out,
    difference: round((moneyIn - moneyOut) - (expected.in - expected.out)),
    status: agrees ? 'done' : 'review', reason: agrees ? undefined : reason, by: actor._id,
  }]);
  await recordAudit(actor, 'account.matched', `Compared ${account} for ${day}: ${agrees ? 'it matches' : `the statement differs. ${reason}`}`, {
    entity: 'account', entityId: match._id, details: { moneyIn, moneyOut, expectedIn: expected.in, expectedOut: expected.out },
  });
  return match;
});

const approveMatch = (id, { actor, note }) => runInTransaction(async () => {
  await needWhole();
  const match = mongoose.isValidObjectId(id) && await AccountMatch.findById(id);
  if (!match) throw httpError(404, 'Not found');
  if (match.status !== 'review') throw httpError(409, 'This does not need approval');
  if (String(match.by) === String(actor._id)) throw httpError(403, 'Someone else must approve this difference');
  Object.assign(match, { status: 'done', approvedBy: actor._id, approvedAt: new Date(), approvalNote: note || undefined });
  await match.save();
  await recordAudit(actor, 'account.approved', `Approved a difference in ${match.account} for ${match.day}: ${match.reason}`, {
    entity: 'account', entityId: match._id, details: { note: note || undefined },
  });
  return match;
});

// --- Closing ---

/** Lock a day. `reasons` explains each thing left open: { rider_cash: '...' }. */
const closeDay = async (day, { actor, reasons, note }) => {
  const closing = await runInTransaction(async () => {
    await needWhole();
    const now = await moneyTime();
    const settings = await getSettings();
    dayStart(day, settings);
    if (day > businessDate(now, settings)) throw httpError(400, 'That day has not begun yet');
    if (await isClosed(day)) throw httpError(409, 'This day is already closed');
    const { start, end: normalEnd } = await rangeOf(day, day, settings);
    const range = { start, end: now < normalEnd ? now : normalEnd };
    const figures = await dayFigures(range);
    const checks = await findChecks(day, range, figures, await currentMatches(day), actor);
    const blocked = checks.filter((c) => c.mustFix);
    if (blocked.length) throw httpError(409, `Finish this first: ${blocked.map((c) => c.label.toLowerCase()).join(', ')}`);
    const leftOpen = checks.map(({ mustFix, ...check }) => ({ ...check, reason: reasons[check.key] || '' }));
    const unexplained = leftOpen.filter((c) => c.reason.length < 3);
    if (unexplained.length) throw httpError(409, `Give a reason for what is left open: ${unexplained.map((c) => c.label.toLowerCase()).join(', ')}`);
    const [saved] = await DayClose.create([{
      day, ...range, closedAt: now, closedBy: actor._id, closedByName: name(actor), figures, leftOpen, note: note || undefined,
    }]);
    await recordAudit(actor, 'day.closed', `Closed ${day}: sales Rs ${figures.sales.net}, cash difference Rs ${figures.cash.difference}`, {
      entity: 'day', entityId: day, details: { leftOpen: leftOpen.map((c) => c.key) },
    });
    await planDay(saved);
    return saved.toObject();
  });
  return closing;
};

const listClosings = async ({ page, limit }) => {
  await needWhole();
  const total = await DayClose.countDocuments();
  const found = await DayClose.find().sort({ day: -1 }).skip((page - 1) * limit).limit(limit).lean();
  return {
    closings: found.map((c) => ({
      _id: c._id, day: c.day, closedAt: c.closedAt, closedByName: c.closedByName, net: c.figures.sales.net, difference: c.figures.cash.difference, leftOpen: c.leftOpen.length,
    })),
    page, pages: Math.max(1, Math.ceil(total / limit)), total,
  };
};

/** Sales of the last days, oldest first. */
const trend = async (days) => {
  const settings = await getSettings();
  const today = businessDate(new Date(), settings);
  return Promise.all(Array.from({ length: days }, async (_, i) => {
    const day = addDays(today, i - days + 1);
    const { net } = await salesFigures(await rangeOf(day, day, settings));
    return { day, net, closed: await isClosed(day) };
  }));
};

const getClosing = async (day) => { await needWhole(); return DayClose.findOne({ day }).lean(); };

module.exports = { viewDay, matchAccount, approveMatch, closeDay, closingFor, listClosings, getClosing, trend, forViewer };
