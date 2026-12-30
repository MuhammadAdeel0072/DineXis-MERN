const asyncHandler = require('express-async-handler');
const insights = require('../services/insightService');
const { readPeriod } = require('../services/insightPeriod');
const { cleanText } = require('../services/orderService');

// Every page takes ?period=today|yesterday|7d|28d|84d|month, or
// ?period=custom&from=2026-01-01&to=2026-01-31, and answers with that period
// and the same weekdays before it.
const page = (figures) => asyncHandler(async (req, res) => {
  res.json(await figures(await insights.fairly(await readPeriod(req.query)), req.user, req));
});

module.exports = {
  getOverview: page(insights.overview), // GET /api/analytics/overview
  getSales: page(insights.sales), // GET /api/analytics/sales
  getMenu: page(insights.menu), // GET /api/analytics/menu
  getCosts: page(insights.costs), // GET /api/analytics/costs
  getService: page(insights.service), // GET /api/analytics/service
  getGuests: page(insights.guests), // GET /api/analytics/guests
  getBranches: page(insights.branches), // GET /api/analytics/branches
  // GET /api/analytics/bills?channel&sort=largest&page
  getBills: page((period, user, req) => insights.bills(period, req.query)),
  // GET /api/analytics/dishes/:product?size
  getDish: page((period, user, req) => insights.dish(period, user, req.params.product, cleanText(req.query.size, 100))),
};
