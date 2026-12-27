const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const StockCount = require('../models/StockCount');
const IngredientMovement = require('../models/IngredientMovement');
const stock = require('../services/ingredientService');
const { saveRecipe, listRecipes } = require('../services/recipeService');
const { can } = require('../services/permissions');
const { readRange } = require('./reportController');
const { httpError } = require('../services/httpError');

const seesPrices = (user) => can(user, 'stock.manage'); // the kitchen counts, but does not buy
const pageOf = (query, size) => ({ page: Math.max(1, parseInt(query.page, 10) || 1), limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || size)) });
const paged = async (Model, filter, { page, limit }, fill) => {
  const [rows, total] = await Promise.all([
    fill(Model.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).select('-requestKey')).lean(), Model.countDocuments(filter),
  ]);
  return { rows, page, pages: Math.max(1, Math.ceil(total / limit)), total };
};

// @route   GET /api/stock/ingredients
const getIngredients = asyncHandler(async (req, res) => res.json(await stock.listIngredients({ prices: seesPrices(req.user) })));
// @route   GET /api/stock/ingredients/:id   with what it was bought for
const getIngredient = asyncHandler(async (req, res) => res.json(await stock.viewIngredient(req.params.id)));
// @route   POST /api/stock/ingredients {name, unit, quantity, cost, lowAt}
const createIngredient = asyncHandler(async (req, res) => res.status(201).json(await stock.addIngredient(req.body, req.user)));
// @route   PUT /api/stock/ingredients/:id {name, lowAt, inUse}
const updateIngredient = asyncHandler(async (req, res) => res.json(await stock.editIngredient(req.params.id, req.body, req.user)));

// @route   GET /api/stock/movements?ingredient&type&page&limit
const getMovements = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.ingredient) {
    if (!mongoose.isValidObjectId(req.query.ingredient)) throw httpError(400, 'Unknown ingredient');
    filter.ingredient = req.query.ingredient;
  }
  if (IngredientMovement.schema.path('type').enumValues.includes(req.query.type)) filter.type = req.query.type;
  const { rows, ...page } = await paged(IngredientMovement, filter, pageOf(req.query, 25), (q) => q.populate('by', 'firstName lastName').populate('order', 'orderNumber'));
  res.json({ movements: rows, ...page });
});

// @desc    Something was thrown away
// @route   POST /api/stock/waste {ingredient, quantity, cause, note, requestId}
const createWaste = asyncHandler(async (req, res) => {
  const { name, unit, quantity, balanceAfter } = await stock.recordWaste(req.body, req.user);
  res.status(201).json({ name, unit, quantity, balanceAfter });
});

// @desc    What is really on the shelves
// @route   POST /api/stock/counts {lines: [{ingredient, quantity}], note, requestId}
const createCount = asyncHandler(async (req, res) => {
  const { _id, createdAt, note, lines } = (await stock.recordCount(req.body, req.user)).toObject();
  res.status(201).json({
    _id, createdAt, note, lines: lines.map(({ value, ...line }) => (seesPrices(req.user) ? { ...line, value } : line)),
  });
});
// @route   GET /api/stock/counts?page&limit
const getCounts = asyncHandler(async (req, res) => {
  const { rows, ...page } = await paged(StockCount, {}, pageOf(req.query, 10), (q) => q.populate('by', 'firstName lastName'));
  res.json({ counts: rows, ...page });
});

// @desc    Used, wasted and unexplained, in amounts and rupees
// @route   GET /api/stock/report?startDate&endDate
const getReport = asyncHandler(async (req, res) => res.json(await stock.stockReport(await readRange(req.query))));

// @route   GET /api/stock/recipes
const getRecipes = asyncHandler(async (req, res) => res.json({ dishes: await listRecipes({ costs: req.user.role === 'admin' }) }));
// @route   PUT /api/stock/recipes/:productId {parts: [{size | group, option, lines: [{ingredient, quantity}]}]}
const updateRecipe = asyncHandler(async (req, res) => res.json(await saveRecipe(req.params.productId, req.body.parts, req.user)));

module.exports = {
  getIngredients, getIngredient, createIngredient, updateIngredient, getMovements, createWaste, createCount, getCounts, getReport, getRecipes, updateRecipe,
};
