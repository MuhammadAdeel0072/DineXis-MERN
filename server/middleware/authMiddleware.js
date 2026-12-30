const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const { resolveAccess } = require('../services/accountAccess');
const { readToken, isTokenCurrent } = require('../services/session');
const { isMissing } = require('../services/twoStep');
const { can } = require('../services/permissions');
const { continueIn } = require('../services/branchScope');

// Loaded late: the branch service uses models that use this middleware's services.
const readBranch = (...args) => require('../services/branchService').readBranch(...args);

// Protect routes
const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];

      // Decodes token id
      const decoded = readToken(token);

      req.user = await User.findById(decoded.id).select('-password -resetPasswordOTP -resetPasswordExpires -resetPasswordAttempts');

      if (!req.user) {
        res.status(401);
        throw new Error('Not authorized, user not found');
      }

      if (!isTokenCurrent(decoded, req.user)) {
        res.status(401);
        throw new Error('Not authorized, session has been revoked');
      }

      // Deactivated, inactive and removed accounts lose access immediately,
      // not at token expiry.
      const access = await resolveAccess(req.user);
      if (!access.allowed) {
        res.status(401);
        throw new Error('Not authorized, account is inactive');
      }
      req.staffOnLeave = access.onLeave;

      // An owner without the second step can only set it up.
      if (isMissing(req.user) && !req.originalUrl?.startsWith('/api/auth/')) {
        return next(Object.assign(new Error('Set up two-step sign-in first'), { status: 403, reason: 'two_step_needed' }));
      }

      // Staff reach their own branch only; an owner chooses one, or all.
      let { branch } = access;
      const chosen = req.user.role === 'admin' && req.headers['x-branch'];
      if (chosen && chosen !== 'all') {
        branch = await readBranch(chosen, { active: false }).catch(() => undefined); // removed since: all
      }
      if (branch === undefined) next();
      else continueIn(branch, next);
    } catch (error) {
      res.status(401);
      throw new Error('Not authorized, token failed');
    }
  }

  if (!token) {
    res.status(401);
    throw new Error('Not authorized, no token');
  }
});

// Staff on leave may sign in but not do operational work. 403, not 401: the
// session is still valid and the apps sign the user out on 401.
const requireOnDuty = (req, res, next) => {
  if (req.staffOnLeave) {
    res.status(403);
    throw new Error('You are on leave. Operational actions are disabled until you return.');
  }
  next();
};

// For role checks made inside a controller rather than by a route guard.
const isOnDutyAs = (req, ...roles) => !req.staffOnLeave && roles.includes(req.user.role);

// Role-based access (Generic)
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403);
      throw new Error(`Role (${req.user?.role}) is not authorized to access this resource`);
    }
    requireOnDuty(req, res, next);
  };
};

// Permission-based access (see services/permissions.js). 403, so a member of
// staff who opens the wrong screen is not signed out by it.
const requirePermission = (permission) => {
  const guard = (req, res, next) => {
    if (!can(req.user, permission)) {
      res.status(403);
      throw new Error('Your role does not allow this');
    }
    requireOnDuty(req, res, next);
  };
  guard.operational = true;
  return guard;
};
const mayDo = (req, permission) => !req.staffOnLeave && can(req.user, permission);

module.exports = { protect, authorize, requireOnDuty, isOnDutyAs, requirePermission, mayDo };
