// Planned shifts, the time clock, hours and leave.
const asyncHandler = require('express-async-handler');
const Staff = require('../models/Staff');
const RosterShift = require('../models/RosterShift');
const LeaveRequest = require('../models/LeaveRequest');
const work = require('../services/workTime');
const payroll = require('../services/payrollService');
const { sendSlip } = require('./payrollController');
const { inBranch } = require('../services/branchScope');
const { getSettings } = require('../services/settingsService');
const { businessDate, addDays } = require('../services/businessDay');
const { httpError } = require('../services/httpError');

const LONGEST = 62;
const person = ({ _id, name, role, status }) => ({ _id, name, role, status });

// --- My own page ---

const ownRecord = async (req) => {
  if (req.user.role === 'customer') throw httpError(403, 'This page is for staff');
  return Staff.findOne({ email: req.user.email }).select('+pinHash');
};
const needRecord = async (req) => {
  const staff = await ownRecord(req);
  if (!staff) throw httpError(409, 'You are not on the staff list');
  return staff;
};

// @desc    My shifts, hours, leave and pay slips
// @route   GET /api/work/me
const getMine = asyncHandler(async (req, res) => {
  const today = businessDate(new Date(), await getSettings());
  const staff = await ownRecord(req);
  if (!staff) return res.json({ staff: null, today, shifts: [], days: [], leave: [], slips: [] });
  // Someone who moved keeps what they did at the other branch.
  return inBranch(undefined, async () => {
    const [{ days, totals }] = await work.workBetween([staff.toObject()], `${today.slice(0, 7)}-01`, today);
    res.json({
      staff: { ...person(staff), hasPin: Boolean(staff.pinHash) }, today,
      shifts: await RosterShift.find({ staff: staff._id, day: { $gte: today, $lte: addDays(today, 28) }, publishedAt: { $exists: true } }).sort({ startsAt: 1 }).lean(),
      days: days.filter((d) => d.entries.length).map((d) => ({ day: d.day, minutes: d.minutes, entries: d.entries.map(({ _id, from, to }) => ({ _id, from, to })) })), totals,
      leave: await LeaveRequest.find({ staff: staff._id }).sort({ from: -1 }).limit(20).lean(),
      slips: await payroll.ownSlips(staff.toObject()),
    });
  });
});

const askLeave = asyncHandler(async (req, res) => {
  res.status(201).json(await work.askLeave((await needRecord(req))._id, req.body));
});
const cancelLeave = asyncHandler(async (req, res) => {
  res.json(await work.cancelLeave(req.params.id, (await needRecord(req))._id));
});
const setOwnPin = asyncHandler(async (req, res) => {
  await work.setPin((await needRecord(req))._id, req.body.pin, req.user, { own: true });
  res.json({ message: 'PIN saved' });
});
const getOwnSlip = asyncHandler(async (req, res) => {
  const slip = await inBranch(undefined, async () => payroll.oneSlip((await needRecord(req))._id, req.params.month));
  if (slip.status !== 'approved') throw httpError(404, 'There is no pay slip for this month yet');
  sendSlip(res, slip);
});

// --- Roster ---

const readDays = (query) => {
  work.readDays(query.from, query.to, LONGEST);
  return { from: query.from, to: query.to };
};

// @route   GET /api/work/roster?from&to
const getRoster = asyncHandler(async (req, res) => {
  const { from, to } = readDays(req.query);
  const staff = await work.staffHere({ status: { $ne: 'Inactive' } }).select('name role status email').lean();
  res.json({
    today: businessDate(new Date(), await getSettings()),
    staff: staff.map((s) => ({ ...person(s), mayPlan: work.mayManage(req.user, s) })),
    shifts: await RosterShift.find({ day: { $gte: from, $lte: to } }).sort({ startsAt: 1 }).lean(),
    leave: await LeaveRequest.find({ status: 'approved', from: { $lte: to }, to: { $gte: from } }).select('staff from to paid').lean(),
  });
});
const addShift = asyncHandler(async (req, res) => { res.status(201).json(await work.saveShift(null, req.body, req.user)); });
const changeShift = asyncHandler(async (req, res) => { res.json(await work.saveShift(req.params.id, req.body, req.user)); });
const removeShift = asyncHandler(async (req, res) => { await work.removeShift(req.params.id, req.user); res.json({ message: 'Shift removed' }); });
const publish = asyncHandler(async (req, res) => { res.json({ published: await work.publishShifts(req.body, req.user) }); });
const copy = asyncHandler(async (req, res) => { res.json(await work.copyWeek(req.body, req.user)); });

// --- Time clock ---

const getClock = asyncHandler(async (req, res) => { res.json({ people: await work.peopleAtClock() }); });
const useClock = asyncHandler(async (req, res) => { res.json(await work.clock(req.body)); });
const setPin = asyncHandler(async (req, res) => {
  await work.setPin(req.params.staffId, req.body.pin, req.user);
  res.json({ message: 'PIN saved' });
});

// --- Hours ---

// @route   GET /api/work/hours?from&to
const getHours = asyncHandler(async (req, res) => {
  const { from, to } = readDays(req.query);
  const staff = await work.staffHere({ status: { $ne: 'Inactive' } }).select('name role status email attendance').lean();
  const people = await work.workBetween(staff, from, to);
  res.json({ today: businessDate(new Date(), await getSettings()), people: people.map((p) => ({ ...p, staff: person(p.staff), mayChange: work.mayManage(req.user, p.staff) })) });
});
const addHours = asyncHandler(async (req, res) => { res.status(201).json(await work.correctHours(null, req.body, req.user)); });
const changeHours = asyncHandler(async (req, res) => { res.json(await work.correctHours(req.params.id, { ...req.body, remove: false }, req.user)); });
const removeHours = asyncHandler(async (req, res) => { res.json(await work.correctHours(req.params.id, { reason: req.body.reason, remove: true }, req.user)); });

// --- Leave ---

// @route   GET /api/work/leave
const listLeave = asyncHandler(async (req, res) => {
  const found = await LeaveRequest.find({ status: { $ne: 'cancelled' } }).sort({ from: -1 }).limit(200).populate('staff', 'name role email status').lean();
  const leave = found.filter((l) => l.staff).map((l) => ({ ...l, staff: person(l.staff), mayDecide: work.mayManage(req.user, l.staff) }));
  // What waits for an answer first, the soonest at the top.
  const waiting = leave.filter((l) => l.status === 'pending').reverse();
  res.json({ leave: [...waiting, ...leave.filter((l) => l.status !== 'pending')] });
});
const decide = asyncHandler(async (req, res) => { res.json(await work.decideLeave(req.params.id, req.body, req.user)); });

module.exports = {
  getMine, askLeave, cancelLeave, setOwnPin, getOwnSlip, getRoster, addShift, changeShift, removeShift, publish, copy, getClock, useClock, setPin,
  getHours, addHours, changeHours, removeHours, listLeave, decide,
};
