// When a promotion counts. Prices are worked out on the server with this rule,
// so nothing a client sends can start a deal early or bring back an ended one.
const { businessDate } = require('./businessDay');
const { httpError } = require('./httpError');

const DAY = 24 * 3600 * 1000;
// A date picker sends a day without a time, which is stored as midnight UTC.
// It means that whole business day, up to closing time.
const isWholeDay = (date) => date.getTime() % DAY === 0;
const dayOf = (date) => date.toISOString().slice(0, 10);

/** 'live', or why not: 'off', 'scheduled' (not started) or 'ended'. */
const dealState = (deal, now, settings) => {
  if (!deal.isActive) return 'off';
  const { startDate: start, endDate: end } = deal;
  const today = businessDate(now, settings);
  if (start && (isWholeDay(start) ? today < dayOf(start) : now < start)) return 'scheduled';
  if (end && (isWholeDay(end) ? today > dayOf(end) : now >= end)) return 'ended';
  return 'live';
};

const readDate = (value, name) => {
  if (value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw httpError(400, `The ${name} date is not a valid date`);
  return date;
};

/** The dates to save: those sent, otherwise those the deal already has. */
const readDealDates = (body, saved = {}) => {
  const startDate = body.startDate ? readDate(body.startDate, 'start') : saved.startDate || new Date();
  const endDate = body.endDate === undefined ? saved.endDate || null : readDate(body.endDate, 'end');
  const over = endDate && (isWholeDay(endDate) ? dayOf(endDate) < dayOf(startDate) : endDate <= startDate);
  if (over) throw httpError(400, 'The end date must not be before the start date');
  return { startDate, endDate };
};

module.exports = { dealState, readDealDates };
