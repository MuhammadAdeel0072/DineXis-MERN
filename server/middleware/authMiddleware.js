const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const { resolveAccess, isTokenCurrent } = require('../services/accountAccess');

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
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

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

      next();
    } catch (error) {
      console.error(error);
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

module.exports = { protect, authorize, requireOnDuty, isOnDutyAs };
