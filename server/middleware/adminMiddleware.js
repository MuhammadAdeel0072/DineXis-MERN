const { requireOnDuty } = require('./authMiddleware');

// Account management (staff and user accounts): stays available to an admin
// who is on leave.
const accountAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(401);
    throw new Error('Not authorized as an admin');
  }
};

// Everything else an admin does is operational and needs them on duty.
const admin = (req, res, next) => {
  accountAdmin(req, res, () => requireOnDuty(req, res, next));
};

const onlyAdmin = admin;

module.exports = { admin, onlyAdmin, accountAdmin };
