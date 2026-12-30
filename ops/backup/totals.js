// What a database holds, to compare two of them:  mongosh <address> --quiet --file totals.js
// `hash` is MongoDB's own fingerprint of every field of every document.
const sum = (name, match, field) => { const [row] = db[name].aggregate([{ $match: match }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: field } } }]).toArray(); return row ? `${row.n} / ${Math.round(row.total * 100) / 100}` : '0 / 0'; };
const { collections } = db.runCommand({ dbHash: 1 });
const counts = {}; const indexes = {};
for (const name of Object.keys(collections).sort()) { counts[name] = db[name].countDocuments(); indexes[name] = db[name].getIndexes().map((i) => i.name).sort().join(); }
print(JSON.stringify({
  money: {
    orders: sum('orders', {}, '$totalPrice'), paidOrders: sum('orders', { isPaid: true }, '$totalPrice'), payments: sum('payments', {}, '$amount'), tax: sum('payments', {}, '$tax'), refunds: sum('payments', { refundedAmount: { $gt: 0 } }, '$refundedAmount'),
    stock: sum('ingredients', {}, '$quantity'), stockMoves: sum('ingredientmovements', {}, '$change'), loyalty: sum('users', {}, '$loyaltyPoints'), loyaltyMoves: sum('loyaltytransactions', {}, '$points'), wallets: sum('users', {}, '$walletBalance'),
    closings: sum('daycloses', {}, '$figures.sales.received'), expenses: sum('expenses', {}, '$amount'),
  },
  counts, indexes, hash: collections,
}));
