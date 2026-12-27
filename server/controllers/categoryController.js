const asyncHandler = require('express-async-handler');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Deal = require('../models/Deal');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { httpError } = require('../services/httpError');
const { clearMenuCache } = require('../services/cacheService');
const { emitEvent } = require('../services/socketService');

// @desc    Fetch all unique categories
// @route   GET /api/categories
// @access  Public
const getCategories = asyncHandler(async (req, res) => {
    try {
        // Get all categories from the Category model
        // and also any unique categories from products (just in case)
        const dbCategories = await Category.find().lean();
        const productsCategories = await Product.distinct('category').lean();
        
        const dbCategoryNames = dbCategories.map(cat => cat.name);
        const allCategories = [...new Set([...dbCategoryNames, ...productsCategories])].filter(Boolean);
        
        const formattedCategories = allCategories.map(cat => ({
            _id: cat,
            name: cat,
            label: cat
        }));

        res.json(formattedCategories);
    } catch (error) {
        console.error('Fetch Categories Error:', error);
        res.status(500);
        throw new Error('Failed to fetch categories');
    }
});

// @desc    Add a new category
// @route   POST /api/categories
// @access  Private/Admin
const addCategory = asyncHandler(async (req, res) => {
    const { name } = req.body;

    if (typeof name !== 'string' || !name.trim()) {
        res.status(400);
        throw new Error('Category name is required');
    }

    const trimmedName = name.trim();
    
    // Check if exists
    let category = await Category.findOne({ name: trimmedName });
    
    if (!category) {
        category = await Category.create({ name: trimmedName });
    }

    res.status(201).json({ 
        success: true, 
        message: 'Category added successfully',
        category: {
            _id: category.name,
            name: category.name,
            label: category.name
        }
    });
});

// @desc    Rename a category, with its dishes and deals
// @route   PUT /api/categories/:name {name}
// @access  Private: whoever may change the menu
const renameCategory = asyncHandler(async (req, res) => {
    const from = req.params.name;
    const to = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    if (!to) throw httpError(400, 'Category name is required');
    if (to !== from) await runInTransaction(async () => {
        const exists = async (name) => Boolean(await Category.exists({ name }) || await Product.exists({ category: name }));
        if (!await exists(from)) throw httpError(404, 'Category not found');
        if (await exists(to)) throw httpError(409, 'There is already a category with this name');
        await Category.updateOne({ name: from }, { $set: { name: to } }, { upsert: true });
        await Product.updateMany({ category: from }, { $set: { category: to } });
        await Deal.updateMany({ category: from }, { $set: { category: to } });
        await recordAudit(req.user, 'menu.category', `Renamed the category ${from} to ${to}`, { entity: 'category', entityId: to });
    });
    clearMenuCache();
    emitEvent(null, 'adminAction', { type: 'menuUpdate' });
    res.json({ _id: to, name: to, label: to });
});

// @desc    Delete a category
// @route   DELETE /api/categories/:name
// @access  Private/Admin
const deleteCategory = asyncHandler(async (req, res) => {
    const { name } = req.params;

    const dishes = await Product.countDocuments({ category: name });
    if (dishes) throw httpError(409, `${dishes} dishes are still in "${name}". Move them first.`);
    await Category.findOneAndDelete({ name });

    res.json({ 
        success: true, 
        message: 'Category deleted successfully'
    });
});

// @desc    Get products by category
// @route   GET /api/categories/:categoryName/products
// @access  Public
const getCategoryProducts = asyncHandler(async (req, res) => {
    const { categoryName } = req.params;

    if (!categoryName) {
        res.status(400);
        throw new Error('Category name is required');
    }

    const products = await Product.find({ category: categoryName }).lean();

    res.json(products || []);
});

module.exports = {
    getCategories,
    addCategory,
    renameCategory,
    deleteCategory,
    getCategoryProducts
};
