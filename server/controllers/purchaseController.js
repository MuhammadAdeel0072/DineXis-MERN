const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Purchase = require('../models/Purchase');
const PurchaseOrder = require('../models/PurchaseOrder');
const buying = require('../services/supplierService');

const list = async (Model, req, filter = {}) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  if (mongoose.isValidObjectId(req.query.supplier)) filter.supplier = req.query.supplier;
  const [rows, total] = await Promise.all([
    Model.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).select('-requestKey')
      .populate('supplier', 'name phone').populate('by', 'firstName lastName').lean(),
    Model.countDocuments(filter),
  ]);
  return { rows, page, pages: Math.max(1, Math.ceil(total / limit)), total };
};

// @route   GET /api/suppliers   with what each is owed
const getSuppliers = asyncHandler(async (req, res) => res.json({ suppliers: await buying.listSuppliers() }));
// @route   GET /api/suppliers/:id
const getSupplier = asyncHandler(async (req, res) => res.json(await buying.viewSupplier(req.params.id)));
// @route   POST /api/suppliers {name, phone, note, owedBefore}
const createSupplier = asyncHandler(async (req, res) => res.status(201).json(await buying.addSupplier(req.body, req.user)));
// @route   PUT /api/suppliers/:id {name, phone, note, owedBefore, inUse}
const updateSupplier = asyncHandler(async (req, res) => res.json(await buying.editSupplier(req.params.id, req.body, req.user)));
// @route   POST /api/suppliers/:id/payments {amount, paidFrom, reference, day, requestId}
const createPayment = asyncHandler(async (req, res) => {
  const { expense, created } = await buying.paySupplier(req.params.id, req.body, req.user);
  res.status(created ? 201 : 200).json(expense);
});

// @desc    Goods that arrived
// @route   POST /api/purchases {supplier, order, complete, billNumber, lines: [{ingredient, quantity, total}], requestId}
const createPurchase = asyncHandler(async (req, res) => res.status(201).json(await buying.receivePurchase(req.body, req.user)));
// @route   GET /api/purchases?supplier&page&limit
const getPurchases = asyncHandler(async (req, res) => {
  const { rows, ...page } = await list(Purchase, req);
  res.json({ purchases: rows, ...page });
});
// @route   POST /api/purchases/:id/cancel {reason}
const cancelPurchase = asyncHandler(async (req, res) => res.json(await buying.cancelPurchase(req.params.id, req.body, req.user)));

// @route   POST /api/purchases/orders {supplier, lines: [{ingredient, quantity}], note, requestId}
const createOrder = asyncHandler(async (req, res) => res.status(201).json(await buying.placeOrder(req.body, req.user)));
// @route   GET /api/purchases/orders?open=1&supplier&page&limit
const getOrders = asyncHandler(async (req, res) => {
  const { rows, ...page } = await list(PurchaseOrder, req, req.query.open ? { status: { $in: ['ordered', 'part_received'] } } : {});
  res.json({ orders: rows, ...page });
});
// @desc    Cancel an order, or say that the rest will not come
// @route   POST /api/purchases/orders/:id/end {reason}
const endOrder = asyncHandler(async (req, res) => res.json(await buying.endOrder(req.params.id, req.body, req.user)));

module.exports = {
  getSuppliers, getSupplier, createSupplier, updateSupplier, createPayment, createPurchase, getPurchases, cancelPurchase, createOrder, getOrders, endOrder,
};
