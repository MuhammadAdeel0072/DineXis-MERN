const asyncHandler = require('express-async-handler');
const AuditLog = require('../models/AuditLog');
const { cleanText } = require('../services/orderService');

const AREAS = ['payment', 'staff', 'access', 'settings', 'menu', 'order', 'shift', 'rider', 'reservation', 'expense', 'account', 'day', 'table', 'stock', 'purchase', 'zone', 'feedback', 'branch', 'roster', 'attendance', 'leave', 'checklist'];
const OWNER_ONLY = ['staff.salary', 'expense.salary', 'menu.cost'];

// @desc    What staff did to money, access and settings, newest first
// @route   GET /api/audit?area&page&limit
const getAudit = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
  const area = cleanText(req.query.area, 20);
  const rules = [];
  if (AREAS.includes(area)) rules.push({ action: new RegExp(`^${area}\\.`) });
  if (req.user.role !== 'admin') rules.push({ action: { $nin: OWNER_ONLY } });
  const filter = rules.length ? { $and: rules } : {};
  const [entries, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json({ entries, page, pages: Math.max(1, Math.ceil(total / limit)), total });
});

module.exports = { getAudit };
