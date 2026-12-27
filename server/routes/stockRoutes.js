const express = require('express');
const router = express.Router();
const {
  getIngredients, getIngredient, createIngredient, updateIngredient, getMovements, createWaste, createCount, getCounts, getReport, getRecipes, updateRecipe,
} = require('../controllers/stockController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

// The kitchen may see what there is, count it and record waste.
router.use(protect, requirePermission('stock.record'));
router.get('/ingredients', getIngredients);
router.post('/waste', createWaste);
router.post('/counts', createCount);

// Prices, recipes and the history are for managers.
const manage = requirePermission('stock.manage');
router.post('/ingredients', manage, createIngredient);
router.get('/ingredients/:id', manage, getIngredient);
router.put('/ingredients/:id', manage, updateIngredient);
router.get('/movements', manage, getMovements);
router.get('/counts', manage, getCounts);
router.get('/report', manage, getReport);
router.get('/recipes', manage, getRecipes);
router.put('/recipes/:productId', manage, updateRecipe);

module.exports = router;
