// Profit, from recorded sales, recorded expenses, and what dishes cost: the
// owner's own figure, or else what the recipe took at the prices then. Nothing is estimated: what is not known is reported as not known.
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const DishCost = require('../models/DishCost');
const Subscription = require('../models/Subscription');
const { moneyMoved, summarise } = require('./salesService');
const { expenseFigures } = require('./expenseService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { moneyTime } = require('./numberService');
const { NOT_STARTED } = require('./orderRules');
const { httpError } = require('./httpError');
const { round } = require('./money');
const { recipeCosts, loadUses } = require('./recipeService');
const { owedToSuppliers } = require('./supplierService');

const USUAL = ['Ingredients', 'Salary', 'Utilities', 'Rent'];
const sizeKey = (variantName) => String(variantName || '').trim().toLowerCase();
const keyOf = (product, variantName) => `${product}|${sizeKey(variantName)}`;

const loadCosts = async (filter = {}) => {
  const byDish = new Map(); // oldest first
  for (const entry of await DishCost.find(filter).sort({ from: 1, _id: 1 }).lean()) {
    const key = keyOf(entry.product, entry.variantName);
    byDish.set(key, [...(byDish.get(key) || []), entry]);
  }
  return {
    /** What the dish cost at that moment, or null when nobody had said. */
    at: (product, variantName, when) => byDish.get(keyOf(product, variantName))?.findLast((c) => c.from <= when)?.cost ?? null,
    now: (product, variantName) => byDish.get(keyOf(product, variantName))?.at(-1)?.cost ?? null,
  };
};

const cancelledUncooked = (order) => order.status === 'CANCELLED' && NOT_STARTED.includes(order.statusHistory?.at(-2)?.status);

/** Sales and cost of each dish. A refund takes its share from every dish. */
const dishFigures = async ({ paid, refunds }, range) => {
  // Money for a dish that was cancelled before cooking bought no food.
  const when = { ...(range?.start && { $gte: range.start }), ...(range?.end && { $lt: range.end }) };
  const stopped = (await Order.find({ status: 'CANCELLED', $or: [{ isPaid: true }, { paidAmount: { $gt: 0 } }], isSubscriptionOrder: { $ne: true }, cancelledAt: range ? when : { $exists: true } })
    .select('orderItems status statusHistory totalPrice paidAt createdAt cancelledAt').lean()).filter(cancelledUncooked);
  const paymentsOfStopped = await Payment.find({ order: { $in: stopped.map((o) => o._id) }, live: true, paidAt: { $exists: true } }).select('order amount paidAt').lean();
  const ids = [...paid, ...refunds].map((m) => m.order);
  const ITEM = ['product', 'name', 'variantName', 'qty', 'price', 'optionsPrice', 'ingredientUse'].map((key) => `orderItems.${key}`).join(' ');
  const orders = new Map((await Order.find({ _id: { $in: ids } }).select(`${ITEM} totalPrice taxPrice itemsPrice discount`).lean()).map((o) => [String(o._id), o]));
  const costs = await loadCosts();
  const uses = await loadUses([...orders.values(), ...stopped].flatMap((o) => o.orderItems));
  const rows = new Map();
  // `kept`: the part of a dish's price that is left after a reward on the bill.
  const keptOf = (order) => (order.discount && order.itemsPrice ? 1 - order.discount / order.itemsPrice : 1);
  const line = (item, soldAt, share, { qty = 0, cost = 0, kept = 1 }) => {
    const key = keyOf(item.product, item.variantName);
    if (!rows.has(key)) rows.set(key, { product: item.product, name: item.name, variantName: item.variantName, qty: 0, sales: 0, costedSales: 0, cost: 0 });
    const row = rows.get(key);
    const unit = costs.at(item.product, item.variantName, soldAt) ?? uses.get(String(item.ingredientUse))?.foodCost ?? null;
    const sales = item.price * item.qty * share * kept;
    row.qty += item.qty * qty;
    row.sales += sales;
    if (unit === null) return;
    // What the choices cost was never entered, so their price is not counted.
    row.costedSales += (item.price - (item.optionsPrice || 0)) * item.qty * share * kept;
    row.cost += unit * item.qty * cost;
  };
  // Each payment of a split bill stands for its share of every dish on it.
  const shareOf = (order, amount) => (order.totalPrice ? amount / order.totalPrice : 1);
  for (const { order: id, amount, at } of paid) {
    const order = orders.get(String(id));
    const share = order && shareOf(order, amount);
    for (const item of order?.orderItems || []) line(item, at, share, { qty: share, cost: share, kept: keptOf(order) });
  }
  for (const back of refunds) {
    const order = orders.get(String(back.order));
    const beforeTax = order ? order.totalPrice - (order.taxPrice || 0) : 0;
    if (!beforeTax) continue;
    for (const item of order.orderItems) line(item, back.paidAt, -(back.amount - back.tax) / beforeTax, { kept: keptOf(order) });
  }
  for (const order of stopped) {
    const payments = paymentsOfStopped.filter((p) => String(p.order) === String(order._id));
    if (!payments.length) payments.push({ amount: order.totalPrice, paidAt: order.paidAt || order.createdAt });
    for (const { amount, paidAt } of payments) {
      const share = shareOf(order, amount);
      for (const item of order.orderItems) line(item, paidAt, 0, { qty: -share, cost: -share });
    }
  }

  const list = [...rows.values()].map((row) => {
    const known = Math.abs(row.costedSales) > 0.004 || Math.abs(row.cost) > 0.004;
    return {
      product: row.product, name: row.name, variantName: row.variantName, qty: round(row.qty), sales: round(row.sales), costedSales: round(row.costedSales),
      cost: known ? round(row.cost) : null, margin: known ? round(row.costedSales - row.cost) : null,
    };
  }).sort((a, b) => b.sales - a.sales);
  const total = (pick) => round([...rows.values()].reduce((sum, row) => sum + pick(row), 0));
  const [costedSales, cost] = [total((r) => r.costedSales), total((r) => r.cost)];
  return { rows: list, costedSales, uncostedSales: total((r) => r.sales - r.costedSales), cost, margin: round(costedSales - cost) };
};

const profitReport = async (range) => {
  const moved = await moneyMoved(range);
  const sales = summarise(moved);
  const expenses = await expenseFigures(range);
  return {
    statement: {
      sales: sales.net,
      received: sales.received, tax: sales.tax, refunds: sales.refunds,
      expenses: expenses.total,
      byCategory: expenses.byCategory,
      result: round(sales.net - expenses.total),
      missing: USUAL.filter((category) => !(category in expenses.byCategory)),
      owedToSuppliers: await owedToSuppliers(), // now, whatever the period
      mealPlansLeftOut: Boolean(await Subscription.exists({ paymentStatus: 'PAID' })),
    },
    dishes: await dishFigures(moved, range),
  };
};

const listDishCosts = async () => {
  const products = await Product.find({}).select('name category price hasVariants variants').sort({ name: 1 }).lean();
  const [costs, fromRecipe] = [await loadCosts(), await recipeCosts()];
  return products.flatMap((p) => (p.hasVariants && p.variants?.length
    ? p.variants.map((v) => ({ product: p._id, name: p.name, variantName: v.name, category: p.category, price: v.price, cost: costs.now(p._id, v.name), recipeCost: fromRecipe(p._id, v.name) }))
    : [{ product: p._id, name: p.name, category: p.category, price: p.price, cost: costs.now(p._id), recipeCost: fromRecipe(p._id) }]));
};

const setDishCost = (productId, { cost, variantName, actor }) => runInTransaction(async () => {
  const from = await moneyTime();
  const product = mongoose.isValidObjectId(productId) && await Product.findById(productId).lean();
  if (!product) throw httpError(404, 'Dish not found');
  let size;
  if (product.hasVariants && product.variants?.length) {
    size = product.variants.find((v) => sizeKey(v.name) === sizeKey(variantName))?.name;
    if (!size) throw httpError(400, 'Choose the size this cost is for');
  }
  const dish = size ? `${product.name} (${size})` : product.name;
  const [saved] = await DishCost.create([{ product: product._id, variantName: size, cost, from, by: actor._id }]);
  await recordAudit(actor, 'menu.cost', cost === null ? `Removed the cost of "${dish}"` : `Set the cost of "${dish}" to Rs ${cost}`, { entity: 'product', entityId: product._id });
  return saved;
});

module.exports = { USUAL, dishFigures, profitReport, listDishCosts, setDishCost };
