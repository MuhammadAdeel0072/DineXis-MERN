const { requireOnDuty } = require('./authMiddleware');

const isChef = (req, res, next) => {
  if (req.user && (req.user.role === 'chef' || req.user.role === 'admin')) {
    requireOnDuty(req, res, next);
  } else {
    // 403 for roles whose app signs out on 401 (see adminMiddleware).
    res.status(['manager', 'cashier', 'waiter'].includes(req.user?.role) ? 403 : 401);
    throw new Error('Not authorized as an kitchen professional (Chef)');
  }
};

module.exports = { isChef };

