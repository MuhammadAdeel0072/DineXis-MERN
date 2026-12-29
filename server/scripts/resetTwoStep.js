// For an owner who lost their phone and their recovery codes. Make sure who is
// asking first: this leaves only the password between them and the account.
//   node scripts/resetTwoStep.js their@email
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

const reset = async (email) => {
  const User = require('../models/User');
  const { revokeTokens } = require('../services/accountAccess');
  const { runInTransaction } = require('../services/transaction');
  const { recordAudit } = require('../services/auditService');
  return runInTransaction(async () => {
    const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+twoStep');
    if (!user?.twoStepOn) return false;
    user.twoStepOn = false;
    user.twoStep = undefined;
    revokeTokens(user);
    await user.save();
    await recordAudit(null, 'account.two-step-reset', 'Two-step sign-in was reset on the server', { entity: 'User', entityId: user._id });
    return true;
  });
};

const main = async () => {
  await require('../config/db')();
  const done = await reset(process.argv[2]);
  console.log(done ? 'Done. They sign in with their password and set it up again.' : 'No account with this email has two-step sign-in on.');
  await mongoose.disconnect();
  process.exit(done ? 0 : 1);
};
if (require.main === module) {
  if (!process.argv[2]) { console.log('Usage: node scripts/resetTwoStep.js their@email'); process.exit(1); }
  main().catch((error) => { console.error('Not changed:', error.message); process.exit(1); });
}
module.exports = { reset };
