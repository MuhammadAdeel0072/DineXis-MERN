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

module.exports = { runInTransaction };
