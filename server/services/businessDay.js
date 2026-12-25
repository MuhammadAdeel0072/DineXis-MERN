// The restaurant's day, in its own time zone, starting at a chosen hour.
const { httpError } = require('./httpError');

const HOUR = 3600 * 1000;

// How far the time zone is ahead of UTC at that moment, in milliseconds.
const offsetAt = (date, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date).map((p) => [p.type, Number(p.value)]));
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

const nextDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10);

/** From the start of one business day up to, not including, `end`. */
const dayRange = (from, to, settings) => {
  if (to < from) throw httpError(400, 'The end date must not be before the start date');
  return { start: dayStart(from, settings), end: dayStart(nextDay(to), settings) };
};

module.exports = { businessDate, dayStart, dayRange };
