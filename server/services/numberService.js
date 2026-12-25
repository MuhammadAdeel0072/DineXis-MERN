const Counter = require('../models/Counter');

/**
 * The next number in a series. Called inside a transaction, the number is
 * taken only if the transaction succeeds, so the series has no gaps; called
 * outside one, simultaneous callers never wait for each other.
 */
const nextNumber = async (series) => {
  const next = () => Counter.findOneAndUpdate(
    { _id: series }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' }
  );
  try {
    return (await next()).value;
  } catch (error) {
    if (error.code !== 11000 || error.errorLabels?.includes('TransientTransactionError')) throw error;
    return (await next()).value; // two first-ever callers created the series at once
  }
};

module.exports = { nextNumber };
