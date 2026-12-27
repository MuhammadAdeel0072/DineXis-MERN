const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const { adjustStock, setTracking, announceStock, isLow } = require('../services/inventoryService');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');

const readCount = (value, name, min = 0) => {
  if (!Number.isInteger(value) || value < min || value > 1000000) {
    throw httpError(400, `${name} must be a whole number of at least ${min}`);
  }
  return value;
};

// @desc    Every dish with its count
// @route   GET /api/inventory
const getInventory = asyncHandler(async (req, res) => {
  const products = await Product.find({})
    .select('name category trackStock countInStock lowStockThreshold isAvailable').sort({ name: 1 }).lean();
  res.json(products.map((p) => ({ ...p, trackStock: Boolean(p.trackStock), isLow: Boolean(isLow(p)) })));
});

// @desc    Turn counting on or off, or change the low-stock level
// @route   PUT /api/inventory/:id/tracking
const updateTracking = asyncHandler(async (req, res) => {
  const { trackStock, count, lowStockThreshold } = req.body;
  if (typeof trackStock !== 'boolean') throw httpError(400, 'trackStock must be true or false');
  if (count !== undefined) readCount(count, 'The count');
  if (lowStockThreshold !== undefined) readCount(lowStockThreshold, 'The low-stock level');
  const product = await runInTransaction(async () => {
    const saved = await setTracking(req.params.id, { trackStock, count, lowStockThreshold, actor: req.user });
    await recordAudit(req.user, 'stock.tracking', `Counting of "${saved.name}" is ${trackStock ? 'on' : 'off'}`, {
      entity: 'product', entityId: saved._id, details: { count: saved.countInStock, lowStockThreshold: saved.lowStockThreshold },
    });
    return saved;
  });
  announceStock([product._id]);
  res.json(product);
});

// @desc    Record a delivery, waste or a recount
// @route   POST /api/inventory/:id/adjustments
const createAdjustment = asyncHandler(async (req, res) => {
  const { type, quantity } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  if (!['received', 'waste', 'count'].includes(type)) throw httpError(400, 'Type must be received, waste or count');
  readCount(quantity, 'The quantity', type === 'count' ? 0 : 1);
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  const product = await runInTransaction(() => adjustStock(req.params.id, { type, quantity, reason, actor: req.user }));
  announceStock([product._id]);
  res.status(201).json(product);
});

// @desc    What changed the counts, newest first
// @route   GET /api/inventory/movements
const getMovements = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const filter = {};
  if (req.query.product) {
    if (!mongoose.isValidObjectId(req.query.product)) throw httpError(400, 'Unknown product');
    filter.product = req.query.product;
  }
  const [movements, total] = await Promise.all([
    StockMovement.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('by', 'firstName lastName').populate('order', 'orderNumber').lean(),
    StockMovement.countDocuments(filter),
  ]);
  res.json({ movements, page, pages: Math.max(1, Math.ceil(total / limit)), total });
});

module.exports = { getInventory, updateTracking, createAdjustment, getMovements };
