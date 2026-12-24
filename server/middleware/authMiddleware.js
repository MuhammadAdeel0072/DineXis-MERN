const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');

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

      req.user = await User.findById(decoded.id).select('-password -resetPasswordOTP -resetPasswordExpires');

      if (!req.user) {
        res.status(401);
        throw new Error('Not authorized, user not found');
      }

      // Deactivated accounts lose access immediately, not at token expiry.
      if (req.user.isActive === false) {
        res.status(401);
        throw new Error('Not authorized, account is inactive');
      }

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

// Role-based access (Generic)
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403);
      throw new Error(`Role (${req.user?.role}) is not authorized to access this resource`);
    }
    next();
  };
};

module.exports = { protect, authorize };
