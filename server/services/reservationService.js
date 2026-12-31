// Bookings. A booking keeps one table for as long as the owner decided.
const mongoose = require('mongoose');
const Reservation = require('../models/Reservation');
const RestaurantSchedule = require('../models/RestaurantSchedule');
const DiningTable = require('../models/DiningTable');
const Order = require('../models/Order');
const { getSettings } = require('./settingsService');
const { businessDate, dayStart, addDays } = require('./businessDay');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { lockTable } = require('./tableService');
const { cleanText } = require('./orderService');
const { httpError } = require('./httpError');
const { minutes } = require('./menuRules');
const { getAccounts } = require('./paymentConfigService');
const { HOLDS_TABLE, NEXT, isOpenAt } = require('./reservationRules');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const nameOf = (user) => [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email;
const entry = (status, actor, note) => ({ status, at: new Date(), by: actor?._id, byName: actor && nameOf(actor), ...(note && { note }) });

/** Today at the restaurant, whatever time zone the server runs in. */
const today = (settings) => businessDate(new Date(), { ...settings, businessDayStartHour: 0 });

/** The moments a booking begins and ends. */
const periodOf = (day, time, settings) => {
  const startsAt = dayStart(day, { ...settings, businessDayStartHour: minutes(time) / 60 });
  return { startsAt, endsAt: new Date(startsAt.getTime() + settings.reservationMinutes * 60000) };
};

/** The opening hours, once someone has set them. The first ones are placeholders. */
const knownHours = async () => {
  const schedule = await RestaurantSchedule.find({}).lean();
  const decided = schedule.some((entry_) => entry_.updatedAt > entry_.createdAt);
  return decided ? schedule : null;
};

const readWhen = ({ date, time, guests }, settings, { daysAhead }) => {
  const parsed = new Date(date);
  if (!date || Number.isNaN(parsed.getTime()) || typeof time !== 'string' || !TIME.test(time) || !Number.isInteger(guests) || guests < 1 || guests > 50) {
    throw httpError(400, 'Valid reservation date, time and guest count (1-50) are required');
  }
  const day = parsed.toISOString().slice(0, 10);
  const now = today(settings);
  if (day < now) throw httpError(400, 'You cannot book for a past date');
  if (day > addDays(now, daysAhead)) throw httpError(400, `You can only book for the next ${daysAhead} days`);
  return { day, time, guests };
};

const busyTables = async ({ startsAt, endsAt }, except) => {
  const booked = await Reservation.distinct('table', { table: { $exists: true }, status: { $in: HOLDS_TABLE }, startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt }, _id: { $ne: except } });
  // Guests who are eating now may stay as long as a booking lasts.
  const nearly = startsAt.getTime() < Date.now() + (endsAt - startsAt);
  const eating = nearly ? await Order.distinct('table', { table: { $exists: true }, status: { $nin: ['DELIVERED', 'CANCELLED'] } }) : [];
  return new Set([...booked, ...eating].map(String));
};

/** Keep a table: the chosen one, or the smallest that fits. Undefined when the restaurant has set up none. */
const holdTable = async (period, guests, { tableId, except } = {}) => {
  if (tableId) {
    const table = await lockTable(tableId);
    if (!table.inUse) throw httpError(409, `Table ${table.number} is not in use`);
    if ((await busyTables(period, except)).has(String(table._id))) throw httpError(409, `Table ${table.number} is taken at that time`);
    return table;
  }
  const tables = await DiningTable.find({ inUse: true }).sort({ seats: 1, key: 1 }).lean();
  if (!tables.length) return undefined;
  const busy = await busyTables(period, except);
  const table = tables.find((t) => t.seats >= guests && !busy.has(String(t._id)));
  if (!table) throw httpError(409, `No table for ${guests} is free at that time. Please choose another time or call us.`);
  return lockTable(table._id); // of two bookings at once, one starts over and sees the other
};

const assertOpen = (hours, day, time) => {
  if (hours && !isOpenAt(hours, day, time)) throw httpError(409, 'The restaurant is closed at that time');
};

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Whether a time can be booked, and which half hours of that day can. */
const availability = async (query) => {
  const settings = await getSettings();
  const { day, time, guests } = readWhen(query, settings, { daysAhead: query.daysAhead });
  const hours = await knownHours();
  const tables = await DiningTable.find({ inUse: true }).select('seats').lean();
  const fitting = tables.filter((t) => t.seats >= guests);
  const from = periodOf(day, '00:00', settings).startsAt;
  const taken = await Reservation.find({ table: { $exists: true }, status: { $in: HOLDS_TABLE }, startsAt: { $lt: new Date(from.getTime() + 2 * 86400000) }, endsAt: { $gt: from } }).select('table startsAt endsAt').lean();
  const eating = new Set((await Order.distinct('table', { table: { $exists: true }, status: { $nin: ['DELIVERED', 'CANCELLED'] } })).map(String));
  const check = (at) => {
    const { startsAt, endsAt } = periodOf(day, at, settings);
    if (startsAt <= new Date()) return 'That time has passed';
    if (hours && !isOpenAt(hours, day, at)) return 'The restaurant is closed at that time';
    if (!tables.length) return null;
    const nearly = startsAt.getTime() < Date.now() + (endsAt - startsAt);
    const free = fitting.some((t) => !(nearly && eating.has(String(t._id))) && !taken.some((r) => String(r.table) === String(t._id) && r.startsAt < endsAt && r.endsAt > startsAt));
    return free ? null : `No table for ${guests} is free at that time`;
  };
  const message = check(time);
  return { date: day, time, guests, available: !message, message, hoursKnown: Boolean(hours), times: HALF_HOURS.filter((at) => !check(at)) };
};

const ACCOUNT = { EasyPaisa: 'easypaisaNumber', JazzCash: 'jazzcashNumber', 'Bank Transfer': 'bankAccount' };

/**
 * The advance of a booking made online, decided here and not by the sender. It
 * is sent to an account of the restaurant. While there is none, the guest still
 * gets the table and pays at the restaurant.
 */
const readAdvance = async (body, amount) => {
  if (!amount) return { advanceAmount: 0 };
  const accounts = await getAccounts();
  if (!Object.values(ACCOUNT).some((field) => accounts[field])) return { advanceAmount: amount, paymentMethod: 'At restaurant' };
  if (!body.paymentMethod) throw httpError(400, `Send the advance of Rs. ${amount} first, and choose how you sent it`);
  if (!accounts[ACCOUNT[body.paymentMethod]]) throw httpError(400, `${body.paymentMethod} is not available at the moment. Please choose another way to pay the advance.`);
  // A reference is not proof of payment; staff mark it paid after checking.
  const paymentReference = cleanText(body.paymentReference, 200);
  if (!paymentReference) throw httpError(400, 'Enter the transaction reference of the advance');
  return { advanceAmount: amount, paymentMethod: body.paymentMethod, paymentReference };
};

/** Save a booking. `by`: 'online' for the guest, 'staff' at the counter. */
const createReservation = async (body, actor, { by, daysAhead }) => {
  const settings = await getSettings();
  const { day, time, guests } = readWhen({ date: body.reservationDate, time: body.reservationTime, guests: Number(body.numberOfGuests) }, settings, { daysAhead });
  const phone = cleanText(body.phone, 30);
  if (!phone) throw httpError(400, 'Phone number is required');
  const staff = by === 'staff';
  const guestName = cleanText(body.guestName, 100);
  if (staff && !guestName) throw httpError(400, 'Enter the name of the guest');
  if (body.paymentMethod !== undefined && !['EasyPaisa', 'JazzCash', 'Bank Transfer'].includes(body.paymentMethod)) throw httpError(400, 'Invalid payment method');
  const hours = await knownHours();
  const period = periodOf(day, time, settings);
  if (period.startsAt <= new Date()) throw httpError(400, 'That time has passed');
  assertOpen(hours, day, time);
  const requestKey = cleanText(body.requestId, 100) ? `${actor._id}:${cleanText(body.requestId, 100)}` : undefined;
  const advance = await readAdvance(body, staff ? 0 : settings.reservationAdvance);

  const make = () => runInTransaction(async () => {
    const first = requestKey && await Reservation.findOne({ requestKey });
    if (first) return { reservation: first, created: false };
    const table = await holdTable(period, guests, { tableId: staff ? body.tableId : undefined });
    const status = staff ? 'Confirmed' : 'Pending';
    const [reservation] = await Reservation.create([{
      source: by, user: staff ? undefined : actor._id, guestName: staff ? guestName : undefined, requestKey,
      reservationDate: new Date(day), reservationTime: time, numberOfGuests: guests, ...period,
      table: table?._id, tableNumber: table?.number, phone,
      specialRequests: cleanText(body.specialRequests, 500), occasion: cleanText(body.occasion, 100),
      ...advance, paymentStatus: 'Pending', status,
      history: [entry(status, actor)],
    }]);
    if (staff) await recordAudit(actor, 'reservation.added', `Booked ${table ? `table ${table.number}` : 'a table'} for ${guestName}, ${guests} guests, ${day} ${time}`, { entity: 'reservation', entityId: reservation._id });
    return { reservation, created: true };
  });
  try {
    return await make();
  } catch (error) {
    if (requestKey && (error.code === 11000 || error.status === 409)) {
      const first = await Reservation.findOne({ requestKey }); // the same tap was first
      if (first) return { reservation: first, created: false };
    }
    throw error;
  }
};

const load = async (id) => {
  const found = mongoose.isValidObjectId(id) && await Reservation.findById(id);
  if (!found) throw httpError(404, 'Reservation not found');
  if (found.archivedAt) throw httpError(409, 'This reservation is archived and can no longer be changed');
  return found;
};

const moveTo = async (reservation, status, actor, note) => {
  if (!NEXT[reservation.status].includes(status)) throw httpError(409, `A reservation that is ${reservation.status.toLowerCase()} cannot be changed to ${status.toLowerCase()}`);
  if (status === 'No-show' && reservation.startsAt > new Date()) throw httpError(409, 'Their time has not come yet');
  if (status === 'Seated' && reservation.table) {
    const table = await lockTable(reservation.table);
    const taken = await Order.exists({ table: table._id, status: { $nin: ['DELIVERED', 'CANCELLED'] } })
      || await Reservation.exists({ table: table._id, status: 'Seated', _id: { $ne: reservation._id } });
    if (taken) throw httpError(409, `Table ${table.number} still has guests. Choose another table first.`);
  }
  reservation.status = status;
  if (status === 'Cancelled') reservation.cancelReason = note || undefined;
  reservation.history.push(entry(status, actor, note));
};

const changeReservation = (id, { status, paymentStatus, note }, actor) => runInTransaction(async () => {
  const reservation = await load(id);
  const changes = [];
  if (status !== undefined && status !== reservation.status) {
    changes.push(`status from ${reservation.status} to ${status}`);
    await moveTo(reservation, status, actor, note);
  }
  if (paymentStatus !== undefined && paymentStatus !== reservation.paymentStatus) {
    changes.push(`advance payment from ${reservation.paymentStatus} to ${paymentStatus}`);
    reservation.paymentStatus = paymentStatus;
  }
  if (!changes.length) return reservation;
  await reservation.save();
  await recordAudit(actor, 'reservation.changed', `Reservation for ${reservation.reservationDate.toISOString().slice(0, 10)}: ${changes.join(', ')}${note ? `. ${note}` : ''}`, { entity: 'reservation', entityId: reservation._id });
  return reservation;
});

/** The guest no longer comes. */
const cancelOwn = (id, note, user) => runInTransaction(async () => {
  const reservation = await load(id);
  if (String(reservation.user) !== String(user._id)) throw httpError(404, 'Reservation not found');
  if (reservation.status === 'Seated' || (reservation.startsAt && reservation.startsAt <= new Date())) throw httpError(409, 'It is too late to cancel this reservation here. Please call us.');
  await moveTo(reservation, 'Cancelled', user, note);
  await reservation.save();
  return reservation;
});

const chooseTable = (id, tableId, actor) => runInTransaction(async () => {
  const reservation = await load(id);
  if (!['Pending', 'Confirmed'].includes(reservation.status)) throw httpError(409, 'The table of this reservation can no longer be changed');
  const settings = await getSettings();
  const period = reservation.startsAt ? { startsAt: reservation.startsAt, endsAt: reservation.endsAt }
    : periodOf(reservation.reservationDate.toISOString().slice(0, 10), reservation.reservationTime, settings);
  const before = reservation.tableNumber;
  if (!tableId) throw httpError(400, 'Choose a table');
  const table = await holdTable(period, reservation.numberOfGuests, { tableId, except: reservation._id });
  reservation.set({ ...period, table: table._id, tableNumber: table.number });
  await reservation.save();
  await recordAudit(actor, 'reservation.table', `Reservation for ${reservation.reservationDate.toISOString().slice(0, 10)}: table ${before ? `from ${before} ` : ''}to ${table.number}`, { entity: 'reservation', entityId: reservation._id });
  return reservation;
});

module.exports = { today, availability, createReservation, changeReservation, cancelOwn, chooseTable };
