const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const Staff = require('../models/Staff');
const { generatePDFReport, generateExcelReport } = require('../services/reportService');
const { salesFigures } = require('../services/salesService');
const { expenseFigures } = require('../services/expenseService');
const { startOf, endOf, rangeOf } = require('../services/dayService');
const { round } = require('../services/money');
const { getSettings } = require('../services/settingsService');
const { businessDate } = require('../services/businessDay');
const { workBetween } = require('../services/workTime');
const { httpError } = require('../services/httpError');

const FINANCE_NOTE = 'This is sales less recorded expenses, not profit. Salaries, food costs and other bills count only if they were entered as expenses.';
const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en-US')}`;

// Business days, in the restaurant's time zone, with the limits closed days
// were closed at. No dates means all time.
const readRange = async ({ startDate, endDate, date }) => {
  const settings = await getSettings();
  const day = (value) => {
    if (typeof value !== 'string') throw httpError(400, 'Dates must look like 2026-01-31');
    return value.slice(0, 10);
  };
  if (date) return rangeOf(day(date), day(date), settings);
  if (startDate && endDate) return rangeOf(day(startDate), day(endDate), settings);
  if (startDate) return { start: await startOf(day(startDate), settings), from: day(startDate) };
  if (endDate) return { end: await endOf(day(endDate), settings), to: day(endDate) };
  return null;
};
const inRange = (field, range) => (range
  ? { [field]: { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) } } : {});

const customerName = (order) => order.shippingAddress?.fullName || 'Guest';

// A report shows the newest orders and counts them all; a file holds them all.
const ON_SCREEN = 500;
const IN_A_FILE = 20000;
const LISTED = 'orderNumber shippingAddress.fullName totalPrice paymentMethod isPaid paidAmount status paymentStatus refundedAmount createdAt';
const ordersOf = (range) => ({ ...inRange('createdAt', range), mergedInto: null });

const salesReport = async (range, most = ON_SCREEN) => {
  const [figures, orderCount, orders] = await Promise.all([
    salesFigures(range), Order.countDocuments(ordersOf(range)), Order.find(ordersOf(range)).sort('-createdAt').limit(most).select(LISTED).lean(),
  ]);
  // Grouped as before: cash, online transfers, and card (none are taken yet).
  const paymentBreakdown = { Cash: { count: 0, total: 0 }, Online: { count: 0, total: 0 }, Card: { count: 0, total: 0 } };
  for (const [method, row] of Object.entries(figures.byMethod)) {
    const group = paymentBreakdown[method === 'cash' ? 'Cash' : 'Online'];
    group.count += row.count;
    group.total += row.net;
  }
  return { figures, orderCount, orders, paymentBreakdown };
};

// @desc    Get Sales Report
// @route   GET /api/reports/sales
const getSalesReport = asyncHandler(async (req, res) => {
  const { figures, orderCount, orders, paymentBreakdown } = await salesReport(await readRange(req.query));
  res.json({
    totalSales: figures.net, // received, less tax and refunds
    received: figures.received,
    tax: figures.tax,
    refunds: figures.refunds,
    paidOrders: figures.paidOrders,
    orderCount,
    byMethod: figures.byMethod,
    paymentBreakdown,
    orders: orders.map((o) => ({
      id: o._id,
      orderNumber: o.orderNumber,
      customerName: customerName(o),
      totalPrice: o.totalPrice,
      paymentMethod: o.paymentMethod,
      isPaid: o.isPaid,
      paidAmount: o.paidAmount,
      status: o.status,
      paymentStatus: o.paymentStatus,
      refundedAmount: o.refundedAmount || 0,
      createdAt: o.createdAt,
    })),
  });
});

const staffReport = async (range) => {
  const staffList = await User.find({ role: { $in: ['chef', 'rider'] } }).select('firstName lastName email role').lean();
  const orders = await Order.aggregate([
    { $match: { ...inRange('createdAt', range), status: { $ne: 'CANCELLED' } } },
    { $group: { _id: { chef: '$chef', rider: '$rider' }, count: { $sum: 1 }, value: { $sum: '$totalPrice' } } },
  ]);
  const records = await Staff.find({ email: { $in: staffList.map((s) => s.email) } }).lean();
  const work = await workBetween(records, range?.from || '2000-01-01', range?.to || businessDate(new Date(), await getSettings()));
  return staffList.map((member) => {
    const id = String(member._id);
    const handled = orders.filter((o) => String(o._id.rider) === id || String(o._id.chef) === id);
    const { days = 0, absences = 0, late = 0 } = work.find((w) => w.staff.email === member.email)?.totals || {};
    const attendance = { Present: days - late, Absent: absences, Late: late, total: days + absences };
    return {
      id: member._id,
      name: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
      role: member.role,
      ordersCount: handled.reduce((sum, o) => sum + o.count, 0),
      totalValue: round(handled.reduce((sum, o) => sum + o.value, 0)),
      attendance,
    };
  });
};

// @desc    Get Staff Report
// @route   GET /api/reports/staff
const getStaffReport = asyncHandler(async (req, res) => {
  res.json(await staffReport(await readRange(req.query)));
});

const inventoryReport = async (range) => {
  const products = await Product.find({}).sort('name').lean();
  const used = Object.fromEntries((await Order.aggregate([
    { $match: { ...inRange('createdAt', range), status: { $ne: 'CANCELLED' } } },
    { $unwind: '$orderItems' }, { $group: { _id: '$orderItems.product', qty: { $sum: '$orderItems.qty' } } },
  ])).map((row) => [row._id, row.qty]));
  return products.map((p) => {
    const threshold = p.lowStockThreshold ?? 10;
    const isLowStock = Boolean(p.trackStock) && p.countInStock <= threshold;
    let status = 'Not counted';
    if (p.trackStock) status = p.countInStock <= 0 ? 'Out of Stock' : (isLowStock ? 'Low Stock' : 'Available');
    return {
      id: p._id, name: p.name, available: p.trackStock ? p.countInStock : null, used: used[p._id] || 0, lowStockThreshold: threshold, isLowStock, status,
    };
  });
};

// @desc    Get Inventory Report
// @route   GET /api/reports/inventory
const getInventoryReport = asyncHandler(async (req, res) => {
  res.json(await inventoryReport(await readRange(req.query)));
});

const financeReport = async (range) => {
  const [figures, spent] = await Promise.all([salesFigures(range), expenseFigures(range)]);
  return {
    figures, expenses: spent.entries, totalExpenses: spent.total, expenseBreakdown: spent.byCategory, balance: round(figures.net - spent.total),
  };
};

// @desc    Get Financial Report
// @route   GET /api/reports/finance
const getFinancialReport = asyncHandler(async (req, res) => {
  const { figures, expenses, totalExpenses, expenseBreakdown, balance } = await financeReport(await readRange(req.query));
  res.json({
    totalIncome: figures.net,
    refunds: figures.refunds,
    tax: figures.tax,
    totalExpenses,
    netProfit: balance, // name kept for older clients; see `note`
    note: FINANCE_NOTE,
    expenseBreakdown,
    expenseItems: expenses.map((e) => ({ id: e._id, title: e.title, amount: e.amount, category: e.category, date: e.date || e.createdAt })),
  });
});

// @desc    Get Daily Closing Report
// @route   GET /api/reports/daily-closing
const getDailyClosingReport = asyncHandler(async (req, res) => {
  const { startDate, endDate, date } = req.query;
  const range = await readRange(req.query);
  const { figures, expenses, totalExpenses, balance } = await financeReport(range);
  const orders = await Order.find(ordersOf(range)).sort('-createdAt').limit(ON_SCREEN).select('orderNumber totalPrice isPaid status').lean();
  res.json({
    period: date || `${startDate || 'Start'} to ${endDate || 'End'}`,
    totalOrders: await Order.countDocuments(ordersOf(range)),
    totalSales: figures.net,
    refunds: figures.refunds,
    tax: figures.tax,
    byMethod: figures.byMethod,
    totalExpenses,
    finalProfit: balance, // name kept for older clients; see `note`
    note: FINANCE_NOTE,
    orders: orders.map((o) => ({
      id: o._id, number: o.orderNumber, amount: o.totalPrice, status: o.status === 'CANCELLED' ? 'CANCELLED' : (o.isPaid ? 'PAID' : 'PENDING'),
    })),
    expenses: expenses.map((e) => ({ title: e.title, amount: e.amount, category: e.category })),
  });
});

const EXPORTS = {
  sales: async (range) => {
    const { orders, orderCount, figures } = await salesReport(range, IN_A_FILE);
    if (orderCount > IN_A_FILE) throw httpError(400, `This period has ${orderCount} orders. Choose a shorter one: a file holds up to ${IN_A_FILE}.`);
    return {
      title: 'Sales Report',
      headers: ['Order #', 'Date', 'Customer', 'Amount', 'Method', 'Status', 'Paid'],
      rows: [
        ...orders.map((o) => [
          o.orderNumber, new Date(o.createdAt).toLocaleDateString(), customerName(o), rupees(o.totalPrice), o.paymentMethod, o.status, o.isPaid ? 'Yes' : 'No',
        ]),
        ['', '', 'Money received', rupees(figures.received), '', '', ''],
        ['', '', 'Refunds', rupees(figures.refunds), '', '', ''],
        ['', '', 'Tax', rupees(figures.tax), '', '', ''],
        ['', '', 'Sales after tax and refunds', rupees(figures.net), '', '', ''],
      ],
    };
  },
  staff: async (range) => ({
    title: 'Staff Performance Report',
    headers: ['Staff Name', 'Role', 'Orders Handled', 'Total Value', 'Atten. (P/A/L)'],
    rows: (await staffReport(range)).map((s) => [
      s.name, s.role.toUpperCase(), s.ordersCount, rupees(s.totalValue), `${s.attendance.Present}/${s.attendance.Absent}/${s.attendance.Late}`,
    ]),
  }),
  inventory: async (range) => ({
    title: 'Inventory Report',
    headers: ['Product Name', 'Available Stock', 'Ordered', 'Status'],
    rows: (await inventoryReport(range)).map((p) => [p.name, p.available ?? '-', p.used, p.status]),
  }),
  finance: async (range) => {
    const { figures, totalExpenses, balance } = await financeReport(range);
    return {
      title: 'Financial Report',
      headers: ['Category', 'Description', 'Value'],
      rows: [
        ['Sales', 'Money received, less tax and refunds', rupees(figures.net)],
        ['Refunds', 'Given back to customers', rupees(figures.refunds)],
        ['Expenses', 'Recorded expenses', rupees(totalExpenses)],
        ['Sales less expenses', FINANCE_NOTE, rupees(balance)],
      ],
    };
  },
  daily: async (range) => {
    const { figures, totalExpenses, balance } = await financeReport(range);
    return {
      title: 'Daily Closing',
      headers: ['Category', 'Description', 'Value'],
      rows: [
        ...Object.entries(figures.byMethod).map(([method, row]) => [`Received: ${method}`, `${row.count} payments`, rupees(row.received)]),
        ['Refunds', 'Given back to customers', rupees(figures.refunds)],
        ['Tax', 'Collected for the tax office', rupees(figures.tax)],
        ['Sales', 'Received, less tax and refunds', rupees(figures.net)],
        ['Expenses', 'Recorded expenses', rupees(totalExpenses)],
        ['Sales less expenses', FINANCE_NOTE, rupees(balance)],
      ],
    };
  },
};

// @desc    Export Reports
// @route   GET /api/reports/export/:type/:format
const exportReport = asyncHandler(async (req, res) => {
  const { type, format } = req.params;
  if (!Object.hasOwn(EXPORTS, type)) throw httpError(404, 'Unknown report');
  const query = { ...req.query };
  if (type === 'daily' && !query.date && !query.startDate && !query.endDate) query.date = businessDate(new Date(), await getSettings());
  const { title, headers, rows } = await EXPORTS[type](await readRange(query));
  if (format === 'pdf') generatePDFReport(res, title, headers, rows);
  else await generateExcelReport(res, title, headers, rows);
});

module.exports = {
  readRange,
  getSalesReport,
  getStaffReport,
  getInventoryReport,
  getFinancialReport,
  getDailyClosingReport,
  exportReport,
};
