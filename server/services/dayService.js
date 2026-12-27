// Which business day money belongs to. A day normally ends when the next one
// starts, but closing it early ends it at that moment.
const DayClose = require('../models/DayClose');
const { getSettings } = require('./settingsService');
const { businessDate, dayStart, addDays } = require('./businessDay');
const { httpError } = require('./httpError');

const limits = (day) => DayClose.findOne({ day }).select('start end').lean();

const startOf = async (day, settings) => {
  const plain = dayStart(day, settings); // also refuses a wrong date
  const own = await limits(day);
  if (own) return own.start;
  return (await limits(addDays(day, -1)))?.end || plain;
};
const endOf = async (day, settings) => {
  const plain = dayStart(addDays(day, 1), settings);
  const own = await limits(day);
  if (own) return own.end;
  return (await limits(addDays(day, 1)))?.start || plain;
};

/** From the start of one business day up to, not including, `end`. */
const rangeOf = async (from, to = from, settings) => {
  const using = settings || await getSettings();
  if (to < from) throw httpError(400, 'The end date must not be before the start date');
  return { start: await startOf(from, using), end: await endOf(to, using), from, to };
};

const isClosed = async (day) => Boolean(await DayClose.exists({ day }));

/** The day that money moving at this moment counts for. */
const openDayAt = async (now, settings) => {
  let day = businessDate(now, settings);
  while (await isClosed(day) || now >= await endOf(day, settings)) day = addDays(day, 1);
  return day;
};

module.exports = { startOf, endOf, rangeOf, isClosed, openDayAt };
