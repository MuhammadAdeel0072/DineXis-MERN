const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Reservation = require('../models/Reservation');
const Staff = require('../models/Staff');
const { changeStaffAccess, revokeTokens, hasAnotherAdmin } = require('../services/accountAccess');
const { disconnectUser } = require('../services/socketService');
const { recordAudit } = require('../services/auditService');
const { salesFigures } = require('../services/salesService');
const { getSettings } = require('../services/settingsService');
const { businessDate, dayStart } = require('../services/businessDay');
const { rangeOf } = require('../services/dayService');
const { cleanText } = require('../services/orderService');

// Never expose password hashes or password-reset OTPs, even to admins.
const USER_FIELDS = '-password -resetPasswordOTP -resetPasswordExpires';

// @desc    Get dashboard statistics
// @route   GET /api/admin/stats
// @access  Private/Admin
const getAdminStats = asyncHandler(async (req, res) => {
  const totalUsers = await User.countDocuments({});
  const totalOrders = await Order.countDocuments({});
  const totalProducts = await Product.countDocuments({});
  const totalReservations = await Reservation.countDocuments({});
  
  const recentOrders = await Order.find({})
    .sort({ createdAt: -1 })
    .limit(5)
    .populate('user', 'firstName lastName')
    .lean();

  const totalRevenue = (await salesFigures()).net;
  const settings = await getSettings();
  const day = businessDate(new Date(), settings);
  const today = dayStart(day, settings);
  const ordersToday = await Order.countDocuments({ createdAt: { $gte: today }, status: { $ne: 'CANCELLED' } });
  const salesToday = (await salesFigures(await rangeOf(day, day, settings))).net;

  // Get order statistics
  const orderStatsResult = await Order.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  // Get popular items
  const popularItemsResult = await Order.aggregate([
    { $unwind: '$orderItems' },
    { $group: { 
        _id: '$orderItems.name', 
        totalSold: { $sum: '$orderItems.qty' } 
      } 
    },
    { $sort: { totalSold: -1 } },
    { $limit: 10 }
  ]);

  // Get subscription statistics
  const activeSubscriptions = await Subscription.countDocuments({ status: 'ACTIVE' });
  const pausedSubscriptions = await Subscription.countDocuments({ status: 'PAUSED' });
  const expiringSubscriptions = await Subscription.countDocuments({ 
    status: 'ACTIVE', 
    remainingDays: { $lte: 3 } 
  });

  // Get subscription revenue (Only PAID)
  const subRevenueResult = await Subscription.aggregate([
    { $match: { paymentStatus: 'PAID' } },
    { $group: { _id: null, total: { $sum: '$totalPrice' } } }
  ]);
  const subRevenue = subRevenueResult.length > 0 ? subRevenueResult[0].total : 0;

  res.json({
    totalUsers,
    totalOrders,
    totalProducts,
    totalReservations,
    totalRevenue,
    totalSales: totalRevenue, // Alias for frontend compatibility
    ordersToday,
    salesToday,
    recentOrders,
    orderStats: orderStatsResult,
    popularItems: popularItemsResult,
    subscriptionStats: {
        active: activeSubscriptions,
        paused: pausedSubscriptions,
        expiring: expiringSubscriptions,
        revenue: subRevenue
    }
  });
});

// @desc    Get all users for management
// @route   GET /api/admin/users
// @access  Private/Admin
//          With ?page: { users, page, pages, total }, and ?search looks in names,
//          emails and phone numbers. Without: the newest accounts as a list.
const getAllUsers = asyncHandler(async (req, res) => {
  const search = cleanText(req.query.search, 100);
  const pattern = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const filter = search ? { $or: ['firstName', 'lastName', 'email', 'phoneNumber'].map((key) => ({ [key]: pattern })) } : {};
  const paged = req.query.page !== undefined;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const list = User.find(filter).select(USER_FIELDS).sort({ _id: -1 }).skip(paged ? (page - 1) * limit : 0).limit(paged ? limit : 500).lean();
  if (!paged) return res.json(await list);
  const [users, total] = await Promise.all([list, User.countDocuments(filter)]);
  return res.json({ users, page, pages: Math.max(1, Math.ceil(total / limit)), total });
});

// @desc    Update user role
// @route   PUT /api/admin/users/:id/role
// @access  Private/Admin
const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!['customer', 'admin', 'manager', 'cashier', 'waiter', 'chef', 'rider'].includes(role)) {
    res.status(400);
    throw new Error('Invalid role');
  }
  if (req.params.id === req.user._id.toString() && role !== 'admin') {
    res.status(400);
    throw new Error('You cannot remove your own admin role');
  }
  const changedUser = await changeStaffAccess(async () => {
    const user = await User.findById(req.params.id);

    if (user) {
      // Becoming staff needs proof that the person owns the mailbox.
      if (user.role === 'customer' && role !== 'customer') {
        res.status(400);
        throw new Error('Add this person under Staff to send them an invitation');
      }
      if (user.role === 'admin' && role !== 'admin' && !(await hasAnotherAdmin(user._id))) {
        res.status(400);
        throw new Error('The last active administrator cannot be changed');
      }
      if (user.role !== role) {
        const before = user.role;
        user.role = role;
        user.staffInvitePending = false;
        user.permissionChanges = undefined; // they were for the old role
        revokeTokens(user);
        await user.save();
        await recordAudit(req.user, 'access.role', `Changed the role of ${user.email} from ${before} to ${role}`, { entity: 'user', entityId: user._id });

        // Keep the staff record in step with the login.
        const staff = role === 'customer' ? null : await Staff.findOne({ email: user.email });
        if (staff) {
          staff.role = role[0].toUpperCase() + role.slice(1);
          await staff.save();
        }
        return user._id;
      }
      return null;
    }
    res.status(404);
    throw new Error('User not found');
  }, req.user);

  if (changedUser) disconnectUser(changedUser);
  res.json({ message: `User role updated to ${role}` });
});

const Subscription = require('../models/Subscription');

// @desc    Get all subscriptions
// @route   GET /api/admin/subscriptions
// @access  Private/Admin
const getAllSubscriptions = asyncHandler(async (req, res) => {
    const { status, day } = req.query;
    const query = {};
    if (typeof status === 'string' && status) query.status = status;
    if (typeof day === 'string' && day) query['schedule.day'] = day;

    const subscriptions = await Subscription.find(query)
        .populate('user', 'firstName lastName email')
        .populate('schedule.items.product');
    res.json(subscriptions);
});

// @desc    Update subscription status (Admin)
// @route   PUT /api/admin/subscriptions/:id/status
// @access  Private/Admin
const updateSubscriptionStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['PENDING', 'ACTIVE', 'PAUSED', 'COMPLETED', 'EXPIRED', 'CANCELLED'].includes(status)) {
        res.status(400);
        throw new Error('Invalid subscription status');
    }
    const subscription = await Subscription.findById(req.params.id);

    if (subscription) {
        subscription.status = status;
        await subscription.save();
        res.json(subscription);
    } else {
        res.status(404);
        throw new Error('Subscription not found');
    }
});

module.exports = { 
    getAdminStats, 
    getAllUsers, 
    updateUserRole,
    getAllSubscriptions,
    updateSubscriptionStatus
};
