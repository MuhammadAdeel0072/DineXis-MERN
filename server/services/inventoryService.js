// Counted stock. Only dishes with trackStock are counted; the rest are always
// orderable unless marked sold out. All changes run inside a transaction and
// leave a StockMovement.
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const { emitEvent } = require('./socketService');
const { clearMenuCache } = require('./cacheService');
const { httpError } = require('./httpError');
const { useIngredients, returnIngredients } = require('./recipeService');
const { announceLow } = require('./ingredientService');

const recordMovement = (product, type, quantity, change, extra) => StockMovement.create({
  product: product._id, productName: product.name, type, quantity, change, balanceAfter: product.countInStock, ...extra,
});

/** Change a count by `by`; null when that would take more than there is. */
const changeCount = (productId, by, { allowShort = false } = {}) => Product.findOneAndUpdate(
  { _id: productId, trackStock: true, ...(by < 0 && !allowShort && { countInStock: { $gte: -by } }) },
  { $inc: { countInStock: by } },
  { returnDocument: 'after' }
);

const quantities = (orderItems) => {
  const totals = new Map();
  for (const item of orderItems) {
    if (item.product) totals.set(String(item.product), (totals.get(String(item.product)) || 0) + item.qty);
  }
  // Always in the same order, so two orders never wait for each other.
  return [...totals].sort(([a], [b]) => (a < b ? -1 : 1));
};

/**
 * Take the dishes of an order and what their recipes use, or only `items` of it: a later round, named by
 * `batch`. Each counted dish is marked, so it can be put back. allowShort: the
 * food was promised earlier.
 */
const takeStock = async (order, { actor, allowShort, items = order.orderItems, batch } = {}) => {
  order.stockOnItems = true;
  for (const [productId, qty] of quantities(items)) {
    const before = await Product.findById(productId);
    if (!before?.trackStock) continue;
    const product = await changeCount(productId, -qty, { allowShort });
    if (!product) {
      throw httpError(409, before.countInStock > 0
        ? `Only ${before.countInStock} of "${before.name}" left`
        : `"${before.name}" is sold out`);
    }
    await recordMovement(product, 'sale', qty, -qty, { order: order._id, batch, by: actor?._id });
    for (const item of items) if (String(item.product) === productId) item.stockTaken = true;
  }
  await useIngredients(order, items, { actor, batch });
};

const putBack = async (productId, qty, note) => {
  const product = await changeCount(productId, qty);
  if (product) await recordMovement(product, 'return', qty, qty, note);
};
const recordWaste = async (productId, qty, note) => {
  const product = await Product.findById(productId);
  if (product) await recordMovement(product, 'waste', qty, 0, note);
};

/**
 * After a cancellation, or when `items` come off a bill: put the food back, or
 * record it as wasted if it was cooked. Dishes nobody began go back even when
 * others of the order are cooked.
 */
const releaseStock = async (order, { actor, cooked, reason, items = order.orderItems, batch }) => {
  const note = { order: order._id, by: actor?._id, reason, batch };
  if (!order.stockOnItems) { // orders from before the dishes were marked
    for (const sale of await StockMovement.find({ order: order._id, type: 'sale' })) await (cooked ? recordWaste : putBack)(sale.product, sale.quantity, note);
    return;
  }
  const taken = items.filter((item) => item.stockTaken);
  const wasted = (item) => cooked && item.status !== 'pending';
  for (const [productId, qty] of quantities(taken.filter((item) => !wasted(item)))) await putBack(productId, qty, note);
  for (const [productId, qty] of quantities(taken.filter(wasted))) await recordWaste(productId, qty, note);
  await returnIngredients(order, items, { actor, batch, reason, wasted });
};

/** received: arrived. waste: thrown away. count: this many are really there. */
const adjustStock = async (productId, { type, quantity, reason, actor }) => {
  const before = await Product.findById(productId);
  if (!before) throw httpError(404, 'Product not found');
  if (!before.trackStock) throw httpError(409, 'Turn on counting for this dish first');
  const change = { received: quantity, waste: -quantity, count: quantity - before.countInStock }[type];
  const product = await changeCount(productId, change, { allowShort: type === 'count' });
  if (!product) throw httpError(409, `There are only ${before.countInStock} of "${before.name}"`);
  await recordMovement(product, type === 'count' ? 'adjustment' : type, Math.abs(change), change, { reason, by: actor._id });
  return product;
};

const setTracking = async (productId, { trackStock, count, lowStockThreshold, actor }) => {
  const product = await Product.findById(productId);
  if (!product) throw httpError(404, 'Product not found');
  if (lowStockThreshold !== undefined) product.lowStockThreshold = lowStockThreshold;
  const turnedOn = trackStock && !product.trackStock;
  product.trackStock = trackStock;
  if (turnedOn) {
    if (count === undefined) throw httpError(400, 'Enter how many there are now');
    // Movements from an earlier period of counting must keep adding up.
    const [{ total = 0 } = {}] = await StockMovement.aggregate([
      { $match: { product: product._id } }, { $group: { _id: null, total: { $sum: '$change' } } },
    ]);
    product.countInStock = count;
    await recordMovement(product, 'opening', count, count - total, { by: actor._id, reason: 'Counting turned on' });
  }
  await product.save();
  return product;
};

const isLow = (product) => product.trackStock && product.countInStock <= (product.lowStockThreshold ?? 10);

/** Tell the screens about new counts. Call after the change is saved. */
const announceStock = async (productIds) => {
  announceLow(); // what the dishes are made of
  try {
    const products = await Product.find({ _id: { $in: productIds }, trackStock: true }).lean();
    if (!products.length) return;
    clearMenuCache();
    for (const product of products) {
      emitEvent(null, 'productUpdated', product);
      if (isLow(product)) {
        emitEvent('admin', 'inventoryAlert', {
          id: product._id,
          name: product.name,
          currentStock: product.countInStock,
          status: product.countInStock <= 0 ? 'out-of-stock' : 'low-stock',
        });
      }
    }
  } catch (error) {
    console.error('Could not announce stock:', error.message);
  }
};

module.exports = { takeStock, releaseStock, adjustStock, setTracking, announceStock, isLow };
