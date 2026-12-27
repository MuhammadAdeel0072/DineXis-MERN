// Planned shifts, attendance and leave: the only code that changes them.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Staff = require('../models/Staff');
const RosterShift = require('../models/RosterShift');
const Attendance = require('../models/Attendance');
const LeaveRequest = require('../models/LeaveRequest');
const PaySlip = require('../models/PaySlip');
const { getSettings } = require('./settingsService');
const { businessDate, dayStart, addDays, attendanceDay, localClock } = require('./businessDay');
const { minutes: clockMinutes } = require('./menuRules');
const { currentBranch, inBranch } = require('./branchScope');
const { BELOW_MANAGER } = require('./permissions');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PIN_TRIES = 5;
const PIN_WAIT = 15 * 60000;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const nameOf = (user) => [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
const minutesOf = (entry) => (entry.outAt ? Math.round((entry.outAt - entry.inAt) / 60000) : 0);

const readDay = (value) => {
  if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw httpError(400, 'Dates must look like 2026-01-31');
  return value;
};
const readDays = (from, to, most) => {
  readDay(from); readDay(to);
  if (to < from) throw httpError(400, 'The last day must not be before the first');
  if (addDays(from, most) <= to) throw httpError(400, `Choose at most ${most} days`);
};
const readReason = (value) => {
  const reason = text(value, 300);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  return reason;
};

/** The moment of a clock time in a business day, which may be after midnight. */
const momentOf = (day, time, settings) => {
  const early = clockMinutes(time) < settings.businessDayStartHour * 60;
  return dayStart(early ? addDays(day, 1) : day, { ...settings, businessDayStartHour: clockMinutes(time) / 60 });
};
const readPeriod = ({ day, from, to }, settings) => {
  readDay(day);
  if (!TIME.test(from) || !TIME.test(to) || from === to) throw httpError(400, 'Enter when it starts and ends, such as 18:00 and 23:30');
  const startsAt = momentOf(day, from, settings);
  let endsAt = momentOf(day, to, settings);
  if (endsAt <= startsAt) endsAt = momentOf(addDays(day, 1), to, settings);
  return { day, from, to, startsAt, endsAt };
};

// --- Whose work this is ---

const inScope = () => (currentBranch() === undefined ? {} : { branch: currentBranch() });
const staffHere = (filter = {}) => Staff.find({ ...inScope(), ...filter }).sort({ name: 1 });

/** Managers arrange the work of people below them, never their own. */
const mayManage = (actor, staff) => actor.role === 'admin' || (BELOW_MANAGER.includes(staff.role) && staff.email !== actor.email);

/** Load a person for a change. Two changes to one person run one by one. */
const lockStaff = async (id, actor) => {
  const staff = mongoose.isValidObjectId(id) && await Staff.findOneAndUpdate({ _id: id, ...inScope() }, { $inc: { workChanges: 1 } }, { returnDocument: 'after' });
  if (!staff) throw httpError(404, 'Staff member not found');
  if (actor && !mayManage(actor, staff)) throw httpError(403, 'Only the owner can change this for this person');
  return staff;
};
/** An approved pay slip is what was agreed: its hours cannot change under it. */
const assertNotPaid = async (staff, ...days) => {
  const months = [...new Set(days.map((day) => day.slice(0, 7)))];
  if (await PaySlip.exists({ staff: staff._id, month: { $in: months }, status: 'approved' })) {
    throw httpError(409, `The pay of ${staff.name} for that month is approved. The owner must reopen it first.`);
  }
};

// --- Planned shifts ---

const approvedLeave = (staff, from, to) => LeaveRequest.findOne({ staff, status: 'approved', from: { $lte: to }, to: { $gte: from } }).lean();

const saveShift = (id, body, actor) => runInTransaction(async () => {
  const settings = await getSettings();
  const shift = id ? mongoose.isValidObjectId(id) && await RosterShift.findById(id) : new RosterShift();
  if (!shift) throw httpError(404, 'Shift not found');
  const staff = await lockStaff(id ? shift.staff : body.staffId, actor);
  if (staff.status === 'Inactive') throw httpError(409, `${staff.name} no longer works here`);
  const period = readPeriod(body, settings);
  if (await RosterShift.exists({ staff: staff._id, _id: { $ne: shift._id }, startsAt: { $lt: period.endsAt }, endsAt: { $gt: period.startsAt } })) {
    throw httpError(409, `${staff.name} already has a shift at that time`);
  }
  if (await approvedLeave(staff._id, period.day, period.day)) throw httpError(409, `${staff.name} has the day off`);
  shift.set({ staff: staff._id, branch: staff.branch, ...period, note: text(body.note, 200) });
  await shift.save();
  return shift;
});

const removeShift = (id, actor) => runInTransaction(async () => {
  const shift = mongoose.isValidObjectId(id) && await RosterShift.findById(id);
  if (!shift) throw httpError(404, 'Shift not found');
  await lockStaff(shift.staff, actor);
  await shift.deleteOne();
});

/** Show the planned shifts of these days to the people who have them. */
const publishShifts = async ({ from, to }, actor) => {
  readDays(from, to, 31);
  const { modifiedCount } = await runInTransaction(async () => {
    const result = await RosterShift.updateMany({ day: { $gte: from, $lte: to }, publishedAt: { $exists: false } }, { $set: { publishedAt: new Date() } });
    if (result.modifiedCount) await recordAudit(actor, 'roster.published', `Published ${result.modifiedCount} shifts from ${from} to ${to}`, { entity: 'roster' });
    return result;
  });
  return modifiedCount;
};

/** Plan a week like an earlier one. What does not fit is left out and named. */
const copyWeek = async ({ from, to }, actor) => {
  readDay(from); readDay(to);
  const shift = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (!shift) throw httpError(400, 'Choose another week');
  const shifts = await RosterShift.find({ day: { $gte: from, $lte: addDays(from, 6) } }).populate('staff', 'name').lean();
  let copied = 0;
  const skipped = [];
  for (const old of shifts) {
    const day = addDays(old.day, shift);
    try {
      if (!old.staff) continue;
      await saveShift(null, { staffId: old.staff._id, day, from: old.from, to: old.to, note: old.note }, actor);
      copied += 1;
    } catch (error) {
      if (!error.status) throw error;
      skipped.push(`${day}: ${error.message}`);
    }
  }
  return { copied, skipped };
};

// --- The time clock ---

const setPin = (id, pin, actor, { own } = {}) => runInTransaction(async () => {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) throw httpError(400, 'A PIN has 4 to 6 digits');
  const staff = await lockStaff(id, own ? null : actor);
  await Staff.updateOne({ _id: staff._id }, { $set: { pinHash: await bcrypt.hash(pin, 10), pinFails: 0 }, $unset: { pinLockedUntil: 1 } });
  await recordAudit(actor, 'staff.pin', `Set a new clock PIN for ${staff.name}`, { entity: 'staff', entityId: staff._id });
});

const checkPin = async (id, pin) => {
  const staff = mongoose.isValidObjectId(id) && await Staff.findOne({ _id: id, status: 'Active', ...inScope() }).select('+pinHash name branch pinLockedUntil');
  if (!staff) throw httpError(404, 'Staff member not found');
  if (!staff.pinHash) throw httpError(409, `${staff.name} has no PIN yet. A manager can set one under Staff.`);
  if (staff.pinLockedUntil > new Date()) throw httpError(429, 'Too many wrong PINs. Try again in 15 minutes, or ask a manager for a new PIN.');
  // Counted before it is compared, so many tries at once do not get through.
  const { pinFails } = await Staff.findOneAndUpdate({ _id: staff._id }, { $inc: { pinFails: 1 } }, { returnDocument: 'after', projection: 'pinFails' });
  if (pinFails > PIN_TRIES || !(await bcrypt.compare(typeof pin === 'string' ? pin : '', staff.pinHash))) {
    if (pinFails >= PIN_TRIES) await Staff.updateOne({ _id: staff._id }, { $set: { pinLockedUntil: new Date(Date.now() + PIN_WAIT), pinFails: 0 } });
    throw httpError(403, 'Wrong PIN'); // not 401: the apps sign out on that
  }
  await Staff.updateOne({ _id: staff._id }, { $set: { pinFails: 0 } });
  return staff;
};

const clock = async ({ staffId, pin, action }) => {
  if (!['in', 'out'].includes(action)) throw httpError(400, 'Choose clock in or clock out');
  const staff = await checkPin(staffId, pin);
  const settings = await getSettings();
  const now = new Date();
  if (action === 'in') {
    try {
      return await runInTransaction(async () => {
        await lockStaff(staff._id);
        await assertNotPaid(staff, businessDate(now, settings));
        const [entry] = await Attendance.create([{ staff: staff._id, branch: staff.branch, day: businessDate(now, settings), inAt: now, open: true, source: 'clock' }]);
        return { name: staff.name, entry };
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      throw httpError(409, `${staff.name} is already clocked in. If the last clock-out was forgotten, ask a manager to correct it.`);
    }
  }
  const entry = await Attendance.findOneAndUpdate({ staff: staff._id, open: true }, { $set: { outAt: now }, $unset: { open: 1 } }, { returnDocument: 'after' });
  if (!entry) throw httpError(409, `${staff.name} is not clocked in`);
  return { name: staff.name, entry };
};

/** Who can use the clock here, and who is at work now. */
const peopleAtClock = async () => {
  const people = await staffHere({ status: 'Active' }).select('+pinHash name role').lean();
  const open = await Attendance.find({ open: true, staff: { $in: people.map((p) => p._id) } }).select('staff inAt').lean();
  return people.map((p) => ({ _id: p._id, name: p.name, role: p.role, hasPin: Boolean(p.pinHash), since: open.find((e) => String(e.staff) === String(p._id))?.inAt || null }));
};

// --- Corrections ---

/** Enter, change or take out hours. The reason and what was there are kept. */
const correctHours = (id, body, actor) => runInTransaction(async () => {
  const reason = readReason(body.reason);
  const settings = await getSettings();
  const entry = id ? mongoose.isValidObjectId(id) && await Attendance.findOne({ _id: id, removedAt: null }) : new Attendance({ source: 'manager' });
  if (!entry) throw httpError(404, 'Entry not found');
  const staff = await lockStaff(id ? entry.staff : body.staffId, actor);
  const before = id && { inAt: entry.inAt, outAt: entry.outAt };
  if (id) await assertNotPaid(staff, entry.day);
  const change = { at: new Date(), by: actor._id, byName: nameOf(actor), reason, ...before };
  if (body.remove) {
    entry.set({ removedAt: change.at, open: undefined });
  } else {
    const { day, startsAt, endsAt } = readPeriod(body, settings);
    if (endsAt > new Date()) throw httpError(400, 'Hours can only be entered after they were worked');
    await assertNotPaid(staff, day);
    const others = { staff: staff._id, _id: { $ne: entry._id }, removedAt: null, inAt: { $lt: endsAt }, $or: [{ outAt: { $gt: startsAt } }, { open: true }] };
    // Also where they worked before a move.
    if (await inBranch(undefined, () => Attendance.exists(others))) throw httpError(409, `${staff.name} already has hours at that time`);
    entry.set({ staff: staff._id, branch: id ? entry.branch : staff.branch, day, inAt: startsAt, outAt: endsAt, open: undefined });
  }
  entry.changes.push(change);
  await entry.save();
  const said = body.remove ? 'Took out hours' : `${id ? 'Changed' : 'Entered'} hours: ${body.from} to ${body.to}`;
  await recordAudit(actor, 'attendance.corrected', `${staff.name}, ${entry.day}. ${said}. ${reason}`, { entity: 'staff', entityId: staff._id, details: before || undefined });
  return entry;
});

// --- Leave ---

const askLeave = (staffId, body) => runInTransaction(async () => {
  const { from, to } = body;
  readDays(from, to, 90);
  const settings = await getSettings();
  if (from < businessDate(new Date(), settings)) throw httpError(400, 'Choose days that have not passed');
  const staff = await lockStaff(staffId);
  if (await LeaveRequest.exists({ staff: staff._id, status: { $in: ['pending', 'approved'] }, from: { $lte: to }, to: { $gte: from } })) throw httpError(409, 'You already asked for one of these days');
  const [request] = await LeaveRequest.create([{ staff: staff._id, branch: staff.branch, from, to, reason: text(body.reason, 300) }]);
  return request;
});

const cancelLeave = (id, staffId) => runInTransaction(async () => {
  const request = mongoose.isValidObjectId(id) && await LeaveRequest.findOne({ _id: id, staff: staffId });
  if (!request) throw httpError(404, 'Request not found');
  if (request.status !== 'pending') throw httpError(409, 'This was already decided. Please speak to your manager.');
  request.status = 'cancelled';
  await request.save();
  return request;
});

/** Approve or refuse. Shifts planned on those days must be moved first. */
const decideLeave = (id, body, actor) => runInTransaction(async () => {
  const { approve, paid } = body;
  if (typeof approve !== 'boolean') throw httpError(400, 'Approve or refuse the request');
  if (approve && typeof paid !== 'boolean') throw httpError(400, 'Choose whether these days are paid');
  const request = mongoose.isValidObjectId(id) && await LeaveRequest.findById(id);
  if (!request) throw httpError(404, 'Request not found');
  const staff = await lockStaff(request.staff, actor);
  // An approval may be taken back, for example when plans change.
  if (request.status !== 'pending' && !(request.status === 'approved' && !approve)) throw httpError(409, 'This was already decided');
  if (approve) {
    const planned = await RosterShift.find({ staff: staff._id, day: { $gte: request.from, $lte: request.to } }).sort({ day: 1 }).select('day').lean();
    if (planned.length) throw httpError(409, `${staff.name} is planned to work on ${[...new Set(planned.map((s) => s.day))].join(', ')}. Change the roster first.`);
  }
  await assertNotPaid(staff, request.from, request.to);
  request.set({ status: approve ? 'approved' : 'refused', paid: approve ? paid : undefined, decidedBy: actor._id, decidedByName: nameOf(actor), decidedAt: new Date(), answer: text(body.answer, 300) || undefined });
  await request.save();
  await recordAudit(actor, 'leave.decided', `${approve ? `Approved ${paid ? 'paid' : 'unpaid'} leave` : 'Refused leave'} for ${staff.name}, ${request.from} to ${request.to}`, { entity: 'staff', entityId: staff._id });
  return request;
});

// --- What each person did ---

/**
 * For each person and day: planned, worked and off. Days with nothing at all
 * are left out. Works in a transaction.
 */
const workBetween = async (people, from, to) => {
  const ids = people.map((p) => p._id);
  const during = { staff: { $in: ids }, day: { $gte: from, $lte: to } };
  const shifts = await RosterShift.find({ ...during, publishedAt: { $exists: true } }).sort({ startsAt: 1 }).lean();
  const entries = await Attendance.find({ ...during, removedAt: null }).sort({ inAt: 1 }).lean();
  const leaves = await LeaveRequest.find({ staff: { $in: ids }, status: 'approved', from: { $lte: to }, to: { $gte: from } }).lean();
  const now = new Date();
  const settings = await getSettings();
  // As on the restaurant's wall, whatever the time zone of the reader.
  const wall = (date) => {
    if (!date) return null;
    const { minute } = localClock(date, settings);
    return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  };
  return people.map((person) => {
    const mine = (list) => list.filter((item) => String(item.staff) === String(person._id));
    const days = new Map();
    const day = (key) => { if (!days.has(key)) days.set(key, { day: key, shifts: [], entries: [], leave: null, mark: null }); return days.get(key); };
    for (const shift of mine(shifts)) day(shift.day).shifts.push(shift);
    for (const entry of mine(entries)) day(entry.day).entries.push({ ...entry, from: wall(entry.inAt), to: wall(entry.outAt), minutes: minutesOf(entry) });
    for (const leave of mine(leaves)) {
      for (let d = leave.from < from ? from : leave.from; d <= leave.to && d <= to; d = addDays(d, 1)) day(d).leave = { paid: leave.paid };
    }
    // Marks from before the time clock: a day without hours.
    for (const { date, status } of person.attendance || []) {
      const key = attendanceDay(date);
      if (key >= from && key <= to) day(key).mark = status;
    }
    const list = [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => {
      const [shift] = d.shifts;
      const [entry] = d.entries;
      const came = Boolean(entry) || ['Present', 'Late'].includes(d.mark);
      return {
        ...d, minutes: d.entries.reduce((sum, e) => sum + e.minutes, 0), came,
        lateBy: shift && entry ? Math.max(0, Math.floor((entry.inAt - shift.startsAt) / 60000)) : 0,
        absent: !came && !d.leave && (d.mark === 'Absent' || (d.shifts.length > 0 && d.shifts.at(-1).endsAt < now)),
      };
    });
    return {
      staff: person, days: list,
      totals: {
        days: list.filter((d) => d.came).length, minutes: list.reduce((sum, d) => sum + d.minutes, 0), absences: list.filter((d) => d.absent).length,
        late: list.filter((d) => d.lateBy > 0 || (d.mark === 'Late' && !d.entries.length)).length,
        paidLeave: list.filter((d) => d.leave?.paid).length, unpaidLeave: list.filter((d) => d.leave && !d.leave.paid).length,
        open: list.some((d) => d.entries.some((e) => e.open)),
      },
    };
  });
};

module.exports = {
  readDay, readDays, lockStaff, staffHere, mayManage, saveShift, removeShift, publishShifts, copyWeek, setPin, checkPin, clock, peopleAtClock,
  correctHours, askLeave, cancelLeave, decideLeave, workBetween,
};
