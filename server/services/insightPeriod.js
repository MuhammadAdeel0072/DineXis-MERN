// The period a report is about, and the one it is compared with: the same
// weekdays, as many whole weeks earlier as needed. A Friday is never compared
// with a Monday, and a day that is still running only with as much of the
// earlier day as has passed.
const { getSettings } = require('./settingsService');
const { businessDate, addDays } = require('./businessDay');
const { daysBetween } = require('./dayService');
const { httpError } = require('./httpError');

const DAY = 24 * 3600 * 1000;
const LONGEST = 366;
const PRESETS = {
  today: (today) => [today, today],
  yesterday: (today) => [addDays(today, -1), addDays(today, -1)],
  '7d': (today) => [addDays(today, -6), today],
  '28d': (today) => [addDays(today, -27), today],
  '84d': (today) => [addDays(today, -83), today],
  month: (today) => [`${today.slice(0, 8)}01`, today],
};
const DEFAULT = '28d';

const readDay = (value) => {
  const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) throw httpError(400, 'Dates must look like 2026-01-31');
  return value;
};
const lengthOf = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

/** The dates only, so the rules can be tested without a database. */
const datesOf = ({ period = DEFAULT, from, to } = {}, today) => {
  let dates;
  if (period === 'custom') {
    dates = [readDay(from), readDay(to)];
    if (dates[1] < dates[0]) throw httpError(400, 'The end date must not be before the start date');
    if (dates[0] > today) throw httpError(400, 'This period has not begun');
    if (dates[1] > today) dates[1] = today;
  } else if (Object.hasOwn(PRESETS, period)) dates = PRESETS[period](today);
  else throw httpError(400, 'Unknown period');
  const length = lengthOf(...dates);
  if (length > LONGEST) throw httpError(400, 'Choose at most one year');
  const shift = Math.ceil(length / 7) * 7;
  return { key: period, from: dates[0], to: dates[1], length, shift, previous: { from: addDays(dates[0], -shift), to: addDays(dates[1], -shift) } };
};

/** Pieces of a period for a chart: hours of one day, days, or weeks. */
const cut = (days) => {
  if (days.length === 1) {
    const [{ start, end }] = days;
    const hours = [];
    for (let at = start.getTime(); at < end.getTime(); at += 3600 * 1000) hours.push({ key: new Date(at).toISOString(), start: new Date(at), end: new Date(Math.min(at + 3600 * 1000, end.getTime())) });
    return { unit: 'hour', buckets: hours };
  }
  if (days.length <= 92) return { unit: 'day', buckets: days.map(({ day, start, end }) => ({ key: day, start, end })) };
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    weeks.push({ key: week[0].day, to: week.at(-1).day, start: week[0].start, end: week.at(-1).end });
  }
  return { unit: 'week', buckets: weeks };
};

const readPeriod = async (query, now = new Date()) => {
  const settings = await getSettings();
  const today = businessDate(now, settings);
  const dates = datesOf(query, today);
  const days = await daysBetween(dates.from, dates.to, settings);
  const before = await daysBetween(dates.previous.from, dates.previous.to, settings);
  const isLive = dates.to === today;
  const reached = isLive ? new Date(now.getTime() - dates.shift * DAY) : before.at(-1).end;
  const range = { start: days[0].start, end: days.at(-1).end, from: dates.from, to: dates.to };
  const previous = { start: before[0].start, end: reached < before.at(-1).end ? reached : before.at(-1).end, ...dates.previous };
  return {
    settings, now, days, range, previous, length: dates.length, chart: cut(days), chartBefore: cut(before),
    view: { key: dates.key, from: dates.from, to: dates.to, length: dates.length, today, isLive, previous: dates.previous },
  };
};

module.exports = { readPeriod, datesOf, cut };
