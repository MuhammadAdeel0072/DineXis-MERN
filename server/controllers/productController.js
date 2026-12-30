const asyncHandler = require('express-async-handler');
const Product = require('../models/Product');
const { emitEvent } = require('../services/socketService');
const { getCachedMenu, getMenuAnswer, setMenuAnswer, setCachedMenu, clearMenuCache } = require('../services/cacheService');
const { httpError } = require('../services/httpError');
const { runInTransaction } = require('../services/transaction');
const { recordAudit } = require('../services/auditService');
const { cleanText } = require('../services/orderService');
const { readGroups } = require('../services/menuRules');
const { withServed } = require('../services/menuService');
const Menu = require('../models/Menu');
const Recipe = require('../models/Recipe');

const OPTIONAL_FIELDS = [
  'isSpecial', 'isVegetarian', 'spicyLevel', 'dietaryInfo', 'tags', 'preparationTime', 'lowStockThreshold', 'isBestSeller',
];

const readPct = (value) => {
  const code = cleanText(value, 12).replace(/\D/g, '');
  if (code && code.length !== 8) throw httpError(400, 'A PCT code has 8 digits');
  return code || undefined;
};
// Only what was sent. An empty code is removed, because codes are unique.
const readMenuFields = (body) => ({
  ...(body.variationGroups !== undefined && { variationGroups: readGroups(body.variationGroups) }),
  ...(body.pctCode !== undefined && { pctCode: readPct(body.pctCode) }),
  ...(body.code !== undefined && { code: cleanText(body.code, 12).toUpperCase() || undefined }),
});
const codeTaken = (error) => { throw error.code === 11000 && error.keyPattern?.code ? httpError(409, 'Another dish has this code') : error; };

const announceMenuChange = (product) => {
  clearMenuCache();
  emitEvent(null, 'productUpdated', product);
  emitEvent(null, 'adminAction', { type: 'menuUpdate' });
};

// @desc    Fetch all products
// @route   GET /api/products
// @access  Public
const getProducts = asyncHandler(async (req, res) => {
  const { category, isSpecial, dietary } = req.query;
  
  // Try to get from cache if no filters
  if (!category && !isSpecial && !dietary && !req.query.mood) {
    const ready = getMenuAnswer();
    if (ready) return res.type('json').send(ready);
    const cached = getCachedMenu();
    if (cached) {
      const answer = JSON.stringify(await withServed(cached));
      if (getCachedMenu()) setMenuAnswer(answer); // not if the menu changed meanwhile
      return res.type('json').send(answer);
    }
  }

  const query = {};
  if (category) query.category = category;
  if (isSpecial) query.isSpecial = isSpecial === 'true';
  if (dietary) query.dietaryInfo = { $in: dietary.split(',') };
  
  // Mood filtering
  if (req.query.mood) {
    const moodMap = {
      'hungry': ['heavy'],
      'budget': ['budget'],
      'quick': ['quick'],
      'premium': ['premium']
    };
    const tags = moodMap[req.query.mood.toLowerCase()];
    if (tags) {
      query.tags = { $in: tags };
    }
  }

  let products = await Product.find(query).lean();
  
  // Safety check for empty results or missing image URLs
  products = (products || []).map(product => ({
    ...product,
    image: product.image || '/images/sample.jpg'
  }));
  
  // Set cache if no filters
  if (!category && !isSpecial && !dietary && !req.query.mood) {
    setCachedMenu(products);
  }

  return res.json(await withServed(products));
});

// @desc    Fetch products by mood
// @route   GET /api/products/mood/:mood
// @access  Public
const getProductsByMood = asyncHandler(async (req, res) => {
  const moodMap = {
    hungry: ["heavy"],
    budget: ["budget"],
    quick: ["quick"],
    premium: ["premium"]
  };
  const mood = req.params.mood.toLowerCase();
  const tags = moodMap[mood];

  if (!tags) {
    return res.status(400).json({ message: "Invalid mood" });
  }

  let products = await Product.find({
    tags: { $in: tags }
  }).lean();
  
  // Safety check for empty results or missing image URLs
  products = (products || []).map(product => ({
    ...product,
    image: product.image || '/images/sample.jpg'
  }));

  res.json({ success: true, data: products });
});


// @desc    Fetch single product
// @route   GET /api/products/:id
// @access  Public
const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).lean();

  if (product) {
    res.json((await withServed([product]))[0]);
  } else {
    res.status(404);
    throw new Error('Product not found');
  }
});

// @desc    Create a product
// @route   POST /api/products
// @access  Private/Admin
const createProduct = asyncHandler(async (req, res) => {
  const { name, price, description, image, category, countInStock, isSpecial, dietaryInfo, hasVariants, variants, tags } = req.body;

  // Basic validation
  if (!name || !category) {
    res.status(400);
    throw new Error('Please provide name and category');
  }
  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
    res.status(400);
    throw new Error('Price must be a non-negative number');
  }
  if (countInStock !== undefined && (!Number.isFinite(Number(countInStock)) || Number(countInStock) < 0)) {
    res.status(400);
    throw new Error('Stock must be a non-negative number');
  }

  // Gracefully handle empty variants
  const finalHasVariants = hasVariants && variants && variants.length > 0;
  const finalVariants = finalHasVariants ? variants : [];

  const product = new Product({
    name,
    price: price || 0,
    image: image || '/images/sample.jpg',
    category,
    countInStock: countInStock || 0,
    description: description || '',
    isSpecial: isSpecial || false,
    dietaryInfo: dietaryInfo || [],
    hasVariants: finalHasVariants,
    variants: finalVariants,
    tags: tags || [],
  });
  for (const field of OPTIONAL_FIELDS) if (req.body[field] !== undefined) product[field] = req.body[field];
  product.set(readMenuFields(req.body));

  const createdProduct = await product.save().catch(codeTaken);
  
  clearMenuCache();
  emitEvent(null, 'productUpdated', createdProduct);
  emitEvent(null, 'adminAction', { type: 'menuUpdate' });

  res.status(201).json(createdProduct);
});

// @desc    Update a product
// @route   PUT /api/products/:id
// @access  Private/Admin
const updateProduct = asyncHandler(async (req, res) => {
  const { price, hasVariants, variants } = req.body;

  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
    res.status(400);
    throw new Error('Price must be a non-negative number');
  }

  const updatedProduct = await runInTransaction(async () => {
    const product = await Product.findById(req.params.id);
    if (!product) throw httpError(404, 'Product not found');
    const prices = () => [product.price, ...product.variants.map((v) => `${v.name} ${v.price}`),
      ...product.variationGroups.flatMap((g) => g.options.map((o) => `${o.name} ${o.price}`))].join(', ');
    const before = prices();

    // Only what was sent changes.
    for (const field of ['name', 'description', 'image', 'category']) {
      if (req.body[field]) product[field] = req.body[field];
    }
    // Stock is counted on the stock screen, where each change is recorded.
    for (const field of [...OPTIONAL_FIELDS, 'price']) {
      if (req.body[field] !== undefined) product[field] = req.body[field];
    }
    if (hasVariants === false) {
      product.variants = [];
    } else if (Array.isArray(variants)) {
      product.variants = variants;
    }
    product.hasVariants = product.variants.length > 0;
    product.set(readMenuFields(req.body));

    await product.save();
    if (prices() !== before) {
      await recordAudit(req.user, 'menu.price', `Changed the price of ${product.name} from ${before} to ${prices()}`, { entity: 'product', entityId: product._id });
    }
    return product;
  }).catch(codeTaken);
  announceMenuChange(updatedProduct);
  res.json(updatedProduct);
});

// @desc    Mark a dish sold out, or available again
// @route   PATCH /api/products/:id/availability
// @access  Kitchen, counter, managers and admins
const setAvailability = asyncHandler(async (req, res) => {
  const { isAvailable } = req.body;
  if (typeof isAvailable !== 'boolean') throw httpError(400, 'isAvailable must be true or false');
  const product = await Product.findByIdAndUpdate(req.params.id, { $set: { isAvailable } }, { returnDocument: 'after' });
  if (!product) throw httpError(404, 'Product not found');
  announceMenuChange(product);
  res.json(product);
});

// @desc    Delete a product
// @route   DELETE /api/products/:id
// @access  Private/Admin
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);

  if (product) {
    await Product.deleteOne({ _id: product._id });
    await Menu.updateMany({ products: product._id }, { $pull: { products: product._id } });
    await Recipe.deleteOne({ product: product._id });

    clearMenuCache();
    emitEvent(null, 'productUpdated', { _id: product._id, deleted: true });
    emitEvent(null, 'adminAction', { type: 'menuUpdate' });

    res.json({ message: 'Product removed' });
  } else {
    res.status(404);
    throw new Error('Product not found');
  }
});

module.exports = {
  getProducts,
  getProductsByMood,
  getProductById,
  createProduct,
  updateProduct,
  setAvailability,
  deleteProduct,
};
