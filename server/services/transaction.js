const mongoose = require('mongoose');

// Queries inside runInTransaction join its transaction automatically.
mongoose.set('transactionAsyncLocalStorage', true);

/**
 * Run `work` so that all of its database changes happen, or none do.
 *
 * MongoDB rejects one of two simultaneous changes to the same record; that one
 * is run again and then sees the other's result. So `work` may run more than
 * once: load records inside it, keep emails, sockets and responses outside it,
 * and do not run queries in parallel in it. Transactions need a MongoDB
 * replica set (Atlas always is one).
 */
const runInTransaction = (work) => mongoose.connection.transaction(async () => work());

/**
 * The same, one after the other in this process. For work that changes the same
 * few records each time, such as the stock of popular dishes: side by side, all
 * but one would be rejected and start again. A turn is waited for 3 seconds at
 * most, so one that hangs cannot stop the others; the database still decides.
 */
const LONGEST_WAIT = 3000;
let before = Promise.resolve();
const runInTurn = (work, run = runInTransaction) => {
  let timer;
  const turn = Promise.race([before, new Promise((resolve) => { timer = setTimeout(resolve, LONGEST_WAIT); })]);
  const mine = turn.then(() => { clearTimeout(timer); return run(work); });
  before = mine.catch(() => {});
  return mine;
};

module.exports = { runInTransaction, runInTurn };
