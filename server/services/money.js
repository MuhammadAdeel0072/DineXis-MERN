const { httpError } = require('./httpError');

/** An amount in rupees from a request, to the paisa. */
const readAmount = (value, message, { zero = false } = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (!zero && value === 0) || value > 100000000) {
    throw httpError(400, message);
  }
  return Math.round(value * 100) / 100;
};
const round = (amount) => Math.round(amount * 100) / 100;

module.exports = { readAmount, round };
