const { requireOnDuty } = require('./authMiddleware');
const { can } = require('../services/permissions');

// 401 is kept for the roles that always got it. Managers and cashiers use the
// admin app, which signs out on 401, so they get 403.
const refuse = (req, res) => {
  res.status(['manager', 'cashier', 'waiter'].includes(req.user?.role) ? 403 : 401);
  throw new Error('Not authorized as an admin');
};

// Account management (staff and user accounts): stays available to an admin
// who is on leave.
const accountAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') refuse(req, res);
  next();
};

// Everything else an admin does is operational and needs them on duty.
const admin = (req, res, next) => {
  accountAdmin(req, res, () => requireOnDuty(req, res, next));
};

admin.operational = true; // lets a test find every route closed to staff on leave
const onlyAdmin = admin;

// An admin, or a role that has this permission.
const adminOr = (permission) => {
  const guard = (req, res, next) => {
    if (!can(req.user, permission)) refuse(req, res);
    requireOnDuty(req, res, next);
  };
  guard.operational = true;
  return guard;
};

module.exports = { admin, onlyAdmin, accountAdmin, adminOr };
