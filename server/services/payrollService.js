// Pay, for the owner. It adds up what was agreed and what was recorded. It has
// no rules of its own for overtime, absences, part months or tax: the owner
// adds those as lines.
const mongoose = require('mongoose');
const Staff = require('../models/Staff');
const PayTerm = require('../models/PayTerm');
const PaySlip = require('../models/PaySlip');
const Expense = require('../models/Expense');
const { workBetween, lockStaff } = require('./workTime');
const { recordExpense } = require('./expenseService');
const { getSettings } = require('./settingsService');
const { businessDate } = require('./businessDay');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');
const { sameBranch } = require('./branchScope');

const TYPES = ['monthly', 'daily', 'hourly'];
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const readMonth = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw httpError(400, 'Months must look like 2026-01');
  return value;
};
const lastDay = (month) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};
const readMoney = (value, message, { zero = false } = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > 100000000 || (zero ? value < 0 : value <= 0)) throw httpError(400, message);
  return round(value);
};

/** What was agreed for a month; the salary on the staff record before that. */
const termFor = (staff, terms, month) => {
  const found = terms.filter((t) => String(t.staff) === String(staff._id) && t.from <= month).sort((a, b) => b.from.localeCompare(a.from))[0];
  if (found) return { type: found.type, rate: found.rate, from: found.from };
  return staff.salary?.base > 0 ? { type: 'monthly', rate: staff.salary.base, from: null } : null;
};

const setTerm = (staffId, body, actor) => runInTransaction(async () => {
  const settings = await getSettings();
  const type = body.type ?? 'monthly';
  if (!TYPES.includes(type)) throw httpError(400, 'Choose pay by month, day or hour');
  const rate = readMoney(body.rate, 'Enter the pay', { zero: true });
  const from = readMonth(body.from ?? businessDate(new Date(), settings).slice(0, 7));
  const staff = await lockStaff(staffId);
  if (await PaySlip.exists({ staff: staff._id, month: { $gte: from }, status: 'approved' })) throw httpError(409, 'The pay for that month is already approved. Reopen it, or start the new pay later.');
  await PayTerm.updateOne({ staff: staff._id, from }, { $set: { type, rate, by: actor._id } }, { upsert: true });
  // Private: only the owner reads entries with this name.
  await recordAudit(actor, 'staff.salary', `Pay of ${staff.name} from ${from}: Rs ${rate} per ${{ monthly: 'month', daily: 'day', hourly: 'hour' }[type]}`, { entity: 'staff', entityId: staff._id });
  return { type, rate, from };
});

const basePay = (term, { days, minutes }) => {
  if (!term) return 0;
  return round({ monthly: 1, daily: days, hourly: minutes / 60 }[term.type] * term.rate);
};
const totalOf = (base, { lines, advanceTaken }) => round(base + lines.reduce((sum, l) => sum + (l.kind === 'add' ? l.amount : -l.amount), 0) - advanceTaken);
const sum = (list) => round(list.reduce((total, item) => total + item.amount, 0));

/** Advances paid to a person that no approved slip has held back yet. */
const advanceOwed = async (staffId, except) => {
  const given = await Expense.find({ payFor: staffId, payKind: 'advance', voidedAt: null }).select('amount').lean();
  const slips = await PaySlip.find({ staff: staffId, status: 'approved', _id: { $ne: except } }).select('advanceTaken').lean();
  return round(sum(given) - slips.reduce((total, s) => total + s.advanceTaken, 0));
};
const paidFor = async (slipId) => sum(await Expense.find({ paySlip: slipId, voidedAt: null }).select('amount').lean());

const build = (staff, { terms, work, slip, paid = [], owed, month }) => {
  const own = slip || { lines: [], advanceTaken: 0, status: 'draft' };
  const term = termFor(staff, terms, month);
  const { open, late, ...facts } = work.totals;
  const frozen = own.status === 'approved' ? own.frozen : null;
  const base = frozen ? frozen.base : basePay(term, facts);
  const net = frozen ? frozen.net : totalOf(base, own);
  const paidAmount = sum(paid);
  return {
    _id: slip?._id, staffId: staff._id, month, name: frozen?.name || staff.name, role: frozen?.role || staff.role, status: own.status,
    term: frozen ? (frozen.type ? { type: frozen.type, rate: frozen.rate } : null) : term, ...(frozen ? { days: frozen.days, minutes: frozen.minutes, absences: frozen.absences, paidLeave: frozen.paidLeave, unpaidLeave: frozen.unpaidLeave } : facts),
    late, stillClockedIn: open, base, lines: own.lines, advanceTaken: own.advanceTaken, net,
    advanceOwed: owed, paid: paidAmount, due: own.status === 'approved' ? round(net - paidAmount) : 0,
    payments: paid.map((p) => ({ _id: p._id, amount: p.amount, date: p.date, paidFrom: p.paidFrom, reference: p.reference })), approvedAt: slip?.approvedAt,
  };
};

const slipsOf = async (people, month) => {
  const terms = await PayTerm.find({ staff: { $in: people.map((p) => p._id) } }).lean();
  const work = await workBetween(people, `${month}-01`, lastDay(month));
  const slips = await PaySlip.find({ month, staff: { $in: people.map((p) => p._id) } }).lean();
  const result = [];
  for (const [i, staff] of people.entries()) {
    const slip = slips.find((s) => String(s.staff) === String(staff._id));
    const paid = slip ? await Expense.find({ paySlip: slip._id, voidedAt: null }).sort({ date: 1 }).lean() : [];
    result.push(build(staff, { terms, work: work[i], slip, paid, owed: await advanceOwed(staff._id, slip?._id), month }));
  }
  return result;
};

/** Everyone's pay for a month. Someone who left stays in the months they worked. */
const listMonth = async (wanted, branch) => {
  const settings = await getSettings();
  const today = businessDate(new Date(), settings);
  const month = readMonth(wanted || today.slice(0, 7));
  const saved = await PaySlip.distinct('staff', { month });
  const everyone = await Staff.aggregate([{ $match: { $or: [{ isDeleted: { $ne: true }, status: { $ne: 'Inactive' } }, { _id: { $in: saved } }] } }, { $sort: { name: 1 } }, { $project: { pinHash: 0 } }]);
  const slips = await slipsOf(everyone.filter((p) => branch === undefined || sameBranch(p.branch, branch)), month);
  const total = (key) => round(slips.reduce((s, slip) => s + slip[key], 0));
  return { month, isOver: today > lastDay(month), slips, totals: { net: total('net'), paid: total('paid'), due: total('due') } };
};

/** Also finds someone who left. */
const findPerson = async (staffId) => {
  const [staff] = mongoose.isValidObjectId(staffId) ? await Staff.aggregate([{ $match: { _id: new mongoose.Types.ObjectId(String(staffId)) } }, { $project: { pinHash: 0 } }]) : [];
  if (!staff) throw httpError(404, 'Staff member not found');
  return staff;
};

const loadSlip = async (staffId, month) => {
  readMonth(month);
  const staff = await findPerson(staffId);
  // Makes two changes to one person's pay run one after the other.
  await Staff.updateOne({ _id: staff._id }, { $inc: { workChanges: 1 } }, { timestamps: false });
  return { staff, slip: await PaySlip.findOne({ staff: staff._id, month }) };
};

const readLines = (lines) => {
  if (!Array.isArray(lines) || lines.length > 30) throw httpError(400, 'Too many lines');
  return lines.map((line) => {
    const label = text(line?.label, 80);
    if (!label || !['add', 'deduct'].includes(line.kind)) throw httpError(400, 'Say what each line is for');
    return { kind: line.kind, label, amount: readMoney(line.amount, `Enter the amount for ${label}`) };
  });
};

const saveDraft = (staffId, month, body) => runInTransaction(async () => {
  const { staff, slip } = await loadSlip(staffId, month);
  if (slip?.status === 'approved') throw httpError(409, 'This pay is approved. Reopen it to change it.');
  const lines = readLines(body.lines || []);
  const advanceTaken = readMoney(body.advanceTaken ?? 0, 'Enter how much of the advance to hold back', { zero: true });
  if (advanceTaken > await advanceOwed(staff._id)) throw httpError(400, 'That is more than the advances still open');
  const draft = slip || new PaySlip({ staff: staff._id, month });
  draft.set({ lines, advanceTaken });
  await draft.save();
  return (await slipsOf([staff], month))[0];
});

const approve = (staffId, month, { expectedNet }, actor) => runInTransaction(async () => {
  const { staff, slip } = await loadSlip(staffId, month);
  if (slip?.status === 'approved') throw httpError(409, 'This pay is already approved');
  if (businessDate(new Date(), await getSettings()) <= lastDay(month)) throw httpError(409, 'The month is not over yet. To pay something now, record an advance.');
  const [now] = await slipsOf([staff], month);
  if (now.stillClockedIn) throw httpError(409, `${staff.name} is still clocked in on a day of this month. Correct it under Attendance first.`);
  if (now.net !== expectedNet) throw httpError(409, `The hours or pay have changed. It now comes to Rs ${now.net}. Please check it again.`);
  if (now.net < 0) throw httpError(400, 'The deductions are more than the pay');
  if (now.advanceTaken > now.advanceOwed) throw httpError(400, 'That is more than the advances still open');
  const saved = slip || new PaySlip({ staff: staff._id, month });
  saved.set({
    status: 'approved', approvedBy: actor._id, approvedAt: new Date(),
    frozen: {
      name: staff.name, role: staff.role, type: now.term?.type, rate: now.term?.rate, days: now.days, minutes: now.minutes, absences: now.absences,
      paidLeave: now.paidLeave, unpaidLeave: now.unpaidLeave, base: now.base, net: now.net,
    },
  });
  await saved.save();
  await recordAudit(actor, 'staff.salary', `Approved the pay of ${staff.name} for ${month}: Rs ${now.net}`, { entity: 'staff', entityId: staff._id });
  return (await slipsOf([staff], month))[0];
});

const reopen = (staffId, month, actor) => runInTransaction(async () => {
  const { staff, slip } = await loadSlip(staffId, month);
  if (slip?.status !== 'approved') throw httpError(409, 'This pay is not approved');
  if (await paidFor(slip._id) > 0) throw httpError(409, 'Money was already paid for this. Cancel that payment under Expenses first.');
  slip.set({ status: 'draft', frozen: undefined, approvedBy: undefined, approvedAt: undefined });
  await slip.save();
  await recordAudit(actor, 'staff.salary', `Reopened the pay of ${staff.name} for ${month}`, { entity: 'staff', entityId: staff._id });
  return (await slipsOf([staff], month))[0];
});

/** Money that goes to a person: part of an approved slip, or an advance. */
const payOut = async (staffId, month, body, actor) => {
  const amount = readMoney(body.amount, 'Enter the amount');
  if (month) readMonth(month);
  const staff = await findPerson(staffId);
  const { expense, created } = await recordExpense({
    title: month ? `Pay for ${month}: ${staff.name}` : `Advance: ${staff.name}`, amount, category: 'Salary', paidFrom: body.paidFrom, reference: text(body.reference, 100) || undefined,
    branch: staff.branch, payFor: staff._id, payKind: month ? 'pay' : 'advance',
  }, {
    actor, requestId: text(body.requestId, 100), day: text(body.day, 10) || undefined,
    within: async (draft) => {
      if (!month) return;
      const { slip } = await loadSlip(staffId, month);
      if (slip?.status !== 'approved') throw httpError(409, 'Approve this pay first');
      const due = round(slip.frozen.net - await paidFor(slip._id));
      if (amount > due) throw httpError(409, due > 0 ? `Only Rs ${due} is still to be paid` : 'This is already paid');
      draft.paySlip = slip._id;
    },
  });
  return { expense, created };
};

const termsOf = (staffId) => PayTerm.find({ staff: staffId }).sort({ from: -1 }).select('type rate from').lean();

/** What a person may see about their own pay: approved slips. */
const ownSlips = async (staff) => {
  const months = await PaySlip.find({ staff: staff._id, status: 'approved' }).sort({ month: -1 }).limit(12).lean();
  const slips = [];
  for (const { month } of months) slips.push((await slipsOf([staff], month))[0]);
  return slips;
};
const oneSlip = async (staffId, month) => {
  readMonth(month);
  const staff = await findPerson(staffId);
  return (await slipsOf([staff], month))[0];
};

module.exports = { setTerm, listMonth, saveDraft, approve, reopen, payOut, termsOf, ownSlips, oneSlip, advanceOwed };
