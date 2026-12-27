// The rules of a booking, without a database.
const { minutes } = require('./menuRules');

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// A booking in one of these states keeps its table.
const HOLDS_TABLE = ['Pending', 'Confirmed', 'Seated'];
const NEXT = {
  Pending: ['Confirmed', 'Seated', 'Cancelled'],
  Confirmed: ['Seated', 'Cancelled', 'No-show', 'Completed'],
  Seated: ['Completed'],
  Completed: [], Cancelled: [], 'No-show': [],
};
const STATES = Object.keys(NEXT);

/** Whether the restaurant is open on a day (YYYY-MM-DD) at a time ("19:00"). */
const isOpenAt = (schedule, day, time) => {
  const at = minutes(time);
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const hours = (index) => schedule.find((entry) => entry.day === WEEK[index] && entry.isOpen);
  const today = hours(weekday);
  if (today) {
    const [from, to] = [minutes(today.openTime), minutes(today.closeTime)];
    if (from < to ? at >= from && at < to : at >= from) return true;
  }
  // Still open from the evening before.
  const before = hours((weekday + 6) % 7);
  return Boolean(before && minutes(before.closeTime) <= minutes(before.openTime) && at < minutes(before.closeTime));
};

module.exports = { HOLDS_TABLE, NEXT, STATES, isOpenAt };
