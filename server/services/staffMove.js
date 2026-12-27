// Moving a person to another branch.
const Attendance = require('../models/Attendance');
const CashShift = require('../models/CashShift');
const Order = require('../models/Order');
const RosterShift = require('../models/RosterShift');
const LeaveRequest = require('../models/LeaveRequest');
const User = require('../models/User');
const { RIDER_STATUSES } = require('./orderRules');
const { cashHeldBy } = require('./riderService');

/** What they must finish where they are, in words, or null. */
const openWorkOf = async (staff) => {
  if (await Attendance.exists({ staff: staff._id, open: true })) return 'is still clocked in';
  const user = await User.findOne({ email: staff.email }).select('_id').lean();
  if (!user) return null;
  if (await CashShift.exists({ cashier: user._id, status: 'open' })) return 'has an open cash drawer';
  if (await Order.exists({ rider: user._id, status: { $in: RIDER_STATUSES } })) return 'has orders to deliver';
  if ((await cashHeldBy(user._id)).payments.length) return 'still holds delivery cash';
  return null;
};

/** Plans and requests go with them; what was worked stays where it was. */
const moveWork = async (staff, branch) => {
  const to = branch ? { $set: { branch } } : { $unset: { branch: 1 } };
  await RosterShift.updateMany({ staff: staff._id, startsAt: { $gt: new Date() } }, to);
  await LeaveRequest.updateMany({ staff: staff._id, status: { $in: ['pending', 'approved'] } }, to);
};

module.exports = { openWorkOf, moveWork };
