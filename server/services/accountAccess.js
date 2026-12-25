// One place that decides whether an account may sign in and act as staff.
// Used by login, email-code login, every protected request and sockets.
const mongoose = require('mongoose');
const User = require('../models/User');
const Staff = require('../models/Staff');
const AccessLock = require('../models/AccessLock');

// Queries inside changeStaffAccess join its transaction automatically.
mongoose.set('transactionAsyncLocalStorage', true);

// Waiter, Manager and Cashier are staff records without a login.
const LOGIN_ROLES = ['chef', 'rider', 'admin'];
const loginRoleFor = (staffRole) => {
  const role = typeof staffRole === 'string' ? staffRole.toLowerCase() : '';
  return LOGIN_ROLES.includes(role) ? role : null;
};

// Includes removed staff. Staff.find* hides them (see the model's hook), but
// access checks must see a removal; aggregate() is not affected by that hook.
const findStaffRecord = async (email) => {
  const [record] = await Staff.aggregate([
    { $match: { email: String(email).toLowerCase() } },
    { $limit: 1 },
    { $project: { role: 1, status: 1, isDeleted: 1 } },
  ]);
  return record || null;
};

/**
 * allowed: may authenticate at all. onLeave: may authenticate, but must not
 * perform operational work. The staff record is read each time, so a status
 * change or removal applies to the very next request.
 */
const resolveAccess = async (user) => {
  if (!user || user.isActive === false || user.isOnboarded === false) {
    return { allowed: false, onLeave: false };
  }
  if (!LOGIN_ROLES.includes(user.role)) return { allowed: true, onLeave: false };
  const record = await findStaffRecord(user.email);
  if (record && (record.isDeleted || record.status === 'Inactive')) {
    return { allowed: false, onLeave: false };
  }
  return { allowed: true, onLeave: Boolean(record && record.status === 'On Leave') };
};

// Tokens issued before tokenVersion existed carry no version and count as 0.
const isTokenCurrent = (decoded, user) => (decoded.tv || 0) === (user.tokenVersion || 0);

// Call before save(): every token issued so far stops working.
const revokeTokens = (user) => {
  user.tokenVersion = (user.tokenVersion || 0) + 1;
};

const hasAnotherAdmin = async (userId) => {
  const admins = await User.find({ role: 'admin', _id: { $ne: userId } })
    .select('email role isActive isOnboarded').lean();
  for (const admin of admins) {
    if ((await resolveAccess(admin)).allowed) return true;
  }
  return false;
};

/**
 * Run a change to who may sign in as staff, all or nothing and one at a time.
 *
 * Checks such as "is there another admin?" are only true until someone else
 * changes the answer. Every change first writes the same lock record, so of two
 * simultaneous changes MongoDB rejects one, which is retried and then sees the
 * other's result.
 *
 * `work` may run more than once: keep emails, sockets and responses outside
 * it, and do not run queries in parallel in it. Transactions need a MongoDB
 * replica set (Atlas always is one).
 */
const LOCK = { _id: 'staff-access' };
const changeStaffAccess = async (work) => {
  // Created outside the transaction; two first-ever changes may collide here.
  await AccessLock.updateOne(LOCK, { $setOnInsert: { changes: 0 } }, { upsert: true })
    .catch((error) => { if (error.code !== 11000) throw error; });

  return mongoose.connection.transaction(async () => {
    await AccessLock.updateOne(LOCK, { $inc: { changes: 1 } });
    return work();
  });
};

module.exports = {
  changeStaffAccess, loginRoleFor, findStaffRecord, resolveAccess, isTokenCurrent, revokeTokens, hasAnotherAdmin,
};
