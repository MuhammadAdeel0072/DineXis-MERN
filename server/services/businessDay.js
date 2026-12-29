// The restaurant's day, in its own time zone, starting at a chosen hour.
const { httpError } = require('./httpError');

const HOUR = 3600 * 1000;

// Making one takes far longer than using it.
const clocks = new Map();
const clockOf = (timeZone) => {
  if (!clocks.has(timeZone)) {
    clocks.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  return clocks.get(timeZone);
};

// How far the time zone is ahead of UTC at that moment, in milliseconds.
const offsetAt = (date, timeZone) => {
  const parts = Object.fromEntries(clockOf(timeZone).formatToParts(date).map((p) => [p.type, Number(p.value)]));
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return local - Math.floor(date.getTime() / 1000) * 1000;
};

/** The business day a moment belongs to, as YYYY-MM-DD. */
const businessDate = (date, settings) => {
  const local = date.getTime() + offsetAt(date, settings.timezone) - settings.businessDayStartHour * HOUR;
  return new Date(local).toISOString().slice(0, 10);
};

/** When a business day (YYYY-MM-DD) starts. */
const dayStart = (day, settings) => {
  const wall = Date.parse(`${day}T00:00:00Z`) + settings.businessDayStartHour * HOUR;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(wall)) throw httpError(400, 'Dates must look like 2026-01-31');
  const guess = wall - offsetAt(new Date(wall), settings.timezone);
  return new Date(wall - offsetAt(new Date(guess), settings.timezone));
};

/** The clock on the restaurant's wall. */
const localClock = (date, settings) => {
  const local = new Date(date.getTime() + offsetAt(date, settings.timezone));
  return { day: local.toISOString().slice(0, 10), weekday: local.getUTCDay(), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
};

const addDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 24 * HOUR).toISOString().slice(0, 10);

/** From the start of one business day up to, not including, `end`. */
const dayRange = (from, to, settings) => {
  if (to < from) throw httpError(400, 'The end date must not be before the start date');
  return { start: dayStart(from, settings), end: dayStart(addDays(to, 1), settings), from, to };
};

/**
 * Attendance belongs to a day, not a moment. It is saved as midnight UTC of
 * that day; older records hold midnight of the server's own time zone, so the
 * nearest midnight UTC is the day that was meant.
 */
const attendanceDay = (date) => new Date(date.getTime() + 12 * HOUR).toISOString().slice(0, 10);
const attendanceDate = (day) => {
  const date = new Date(/^\d{4}-\d{2}-\d{2}/.test(day) ? `${String(day).slice(0, 10)}T00:00:00Z` : NaN);
  if (Number.isNaN(date.getTime())) throw httpError(400, 'Dates must look like 2026-01-31');
  return date;
};

module.exports = { localClock, businessDate, dayStart, dayRange, addDays, attendanceDay, attendanceDate };
