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

/**
 * The time to write on a payment, refund, expense or closing. Call it inside
 * the transaction: everyone who does so changes the same record, so they happen
 * one after the other and each gets a later time than the last. A closing then
 * sees all money from before its own time, and none can be added behind it.
 */
const moneyTime = async () => {
  const next = () => Counter.findOneAndUpdate(
    { _id: 'money' },
    [{ $set: { value: { $max: [{ $add: [{ $ifNull: ['$value', 0] }, 1] }, Date.now()] } } }],
    { upsert: true, returnDocument: 'after', updatePipeline: true }
  );
  return new Date((await next()).value);
};

module.exports = { nextNumber, moneyTime };
