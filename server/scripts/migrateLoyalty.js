// Gives every customer who already has points the first line of their points
// history. Balances do not change. Without --apply it only shows what it would
// do. It can be run again at any time: finished customers are skipped.
//   node scripts/migrateLoyalty.js            look only
//   node scripts/migrateLoyalty.js --apply    write, then check every balance
//
// Make a backup of the database first. It is safe while the app is running: the
// app itself does the same for a customer whose points change before their turn.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

const migrate = async ({ apply = false, say = console.log } = {}) => {
  const User = require('../models/User');
  const { openAccount, findDifferences } = require('../services/LoyaltyService');
  const { runInTransaction } = require('../services/transaction');
  const total = async () => (await User.aggregate([{ $group: { _id: null, points: { $sum: { $ifNull: ['$loyaltyPoints', 0] } }, people: { $sum: 1 } } }]))[0] || { points: 0, people: 0 };
  const waiting = await User.find({ loyaltySince: null, loyaltyPoints: { $nin: [0, null] } }).select('loyaltyPoints').lean();
  const before = await total();
  say(`${before.people} accounts hold ${before.points} points. ${waiting.length} still need their first line.`);
  if (!apply) { say('Nothing was changed. Run again with --apply to write.'); return { waiting: waiting.length, changed: 0, before: before.points, after: before.points, wrong: [] }; }
  let changed = 0;
  const lost = [];
  for (const { _id, loyaltyPoints } of waiting) {
    const user = await runInTransaction(() => openAccount(_id));
    changed += 1;
    if (user && user.loyaltyPoints !== loyaltyPoints) lost.push(String(_id)); // it changed while we worked; the check below decides
  }
  const after = await total();
  const wrong = await findDifferences();
  say(`Wrote ${changed} first lines. Points before: ${before.points}, after: ${after.points}.${lost.length ? ` ${lost.length} balances moved meanwhile.` : ''}`);
  say(wrong.length ? `PROBLEM: ${wrong.length} balances differ from their history: ${wrong.slice(0, 10).map((w) => w.user).join(', ')}` : 'Every balance is the sum of its history.');
  return { waiting: waiting.length, changed, before: before.points, after: after.points, wrong };
};

if (require.main === module) {
  if (!process.env.MONGO_URI) { console.error('MONGO_URI is not set'); process.exit(1); }
  mongoose.connect(process.env.MONGO_URI).then(() => migrate({ apply: process.argv.includes('--apply') }))
    .then(async ({ wrong }) => { await mongoose.disconnect(); process.exit(wrong.length ? 1 : 0); })
    .catch((error) => { console.error('Stopped:', error.message); process.exit(1); });
}
module.exports = { migrate };
