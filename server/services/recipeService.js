// What each dish is made of, and what an order therefore takes.
const mongoose = require('mongoose');
const Recipe = require('../models/Recipe');
const DishUse = require('../models/DishUse');
const Ingredient = require('../models/Ingredient');
const Product = require('../models/Product');
const { forOrder, readQuantity, exact } = require('./ingredientService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const isDish = (part) => !part.option;
const sizesOf = (product) => (product.hasVariants && product.variants?.length ? product.variants.map((v) => v.name) : [undefined]);

/** The parts a dish can have: one per size, then one per choice. */
const partsOf = (product) => [
  ...sizesOf(product).map((size) => ({ size })),
  ...(product.variationGroups || []).flatMap((g) => g.options.map((o) => ({ group: g.name, option: o.name }))),
];
const findPart = (parts, { size, group, option }) => parts.find((p) => same(p.size, size) && same(p.group, group) && same(p.option, option));

/** Rupees for one portion; null while an ingredient has no price. */
const costOf = (lines, ingredients) => {
  if (!lines?.length) return null;
  const costs = lines.map((l) => ingredients.get(String(l.ingredient))?.cost ?? null);
  return costs.includes(null) ? null : round(lines.reduce((sum, l, i) => sum + l.quantity * costs[i], 0));
};
const loadIngredients = async (ids) => new Map((await Ingredient.find(ids ? { _id: { $in: ids } } : {}).lean()).map((i) => [String(i._id), i]));

const addUp = (uses, items) => {
  const amounts = new Map();
  for (const item of items) {
    for (const line of uses.get(String(item.ingredientUse))?.lines || []) amounts.set(String(line.ingredient), (amounts.get(String(line.ingredient)) || 0) + line.quantity * item.qty);
  }
  return amounts;
};
const loadUses = async (items) => {
  const ids = [...new Set(items.map((item) => item.ingredientUse).filter(Boolean).map(String))]; // many orders, few recipes
  return new Map(ids.length ? (await DishUse.find({ _id: { $in: ids } }).lean()).map((u) => [String(u._id), u]) : []);
};

/** Take what the recipes say. A shortage never stops an order: it is shown as less than zero. */
const useIngredients = async (order, items, { actor, batch }) => {
  const fresh = items.filter((item) => item.product && !item.ingredientUse);
  const recipes = new Map((await Recipe.find({ product: { $in: fresh.map((i) => i.product) } }).lean()).map((r) => [String(r.product), r]));
  if (!recipes.size) return;
  const ingredients = await loadIngredients([...recipes.values()].flatMap((r) => r.parts.flatMap((p) => p.lines.map((l) => l.ingredient))));
  const uses = new Map();
  for (const item of fresh) {
    const parts = recipes.get(String(item.product))?.parts || [];
    const dish = findPart(parts, { size: item.variantName }) || parts.find((p) => isDish(p) && !p.size);
    const extras = (item.selectedOptions || []).map((o) => findPart(parts, { group: o.groupName, option: o.optionName }));
    const lines = [dish, ...extras].filter(Boolean).flatMap((part) => part.lines);
    if (!lines.length) continue;
    const [use] = await DishUse.create([{ product: item.product, lines, foodCost: costOf(dish?.lines, ingredients) }]);
    item.ingredientUse = use._id;
    uses.set(String(use._id), use);
  }
  await forOrder('used', addUp(uses, items), { order: order._id, batch, by: actor?._id });
};

/** Dishes nobody began go back on the shelf; the others are waste. */
const returnIngredients = async (order, items, { actor, batch, reason, wasted }) => {
  const uses = await loadUses(items);
  const extra = { order: order._id, batch, by: actor?._id, reason };
  await forOrder('returned', addUp(uses, items.filter((item) => !wasted(item))), extra);
  await forOrder('waste', addUp(uses, items.filter(wasted)), { ...extra, cause: 'Cancelled order' });
};

// --- Writing recipes ---

const readLines = (lines, known) => {
  if (!Array.isArray(lines) || lines.length > 60) throw httpError(400, 'Enter the ingredients of this dish');
  const seen = new Set();
  return lines.map((line) => {
    const ingredient = known.get(String(line?.ingredient));
    if (!ingredient) throw httpError(400, 'Choose the ingredients from the list');
    if (!ingredient.inUse) throw httpError(400, `"${ingredient.name}" is no longer used`);
    if (seen.has(String(ingredient._id))) throw httpError(400, `"${ingredient.name}" is in this recipe twice`);
    seen.add(String(ingredient._id));
    return { ingredient: ingredient._id, quantity: readQuantity(line.quantity, `Enter how much "${ingredient.name}" one portion takes`) };
  });
};

const saveRecipe = (productId, wanted, actor) => runInTransaction(async () => {
  const product = mongoose.isValidObjectId(productId) && await Product.findById(productId).lean();
  if (!product) throw httpError(404, 'Dish not found');
  if (!Array.isArray(wanted) || wanted.length > 200) throw httpError(400, 'Enter the ingredients of this dish');
  const ids = wanted.flatMap((p) => (Array.isArray(p?.lines) ? p.lines.map((l) => l?.ingredient) : [])).filter((id) => mongoose.isValidObjectId(id));
  // Written, not only read, so none of them can be put away at the same moment.
  await Ingredient.updateMany({ _id: { $in: ids } }, { $inc: { changes: 1 } });
  const known = await loadIngredients(ids);
  const allowed = partsOf(product);
  const parts = [];
  for (const part of wanted) {
    const place = part && findPart(allowed, part);
    if (!place) throw httpError(400, `"${product.name}" does not have this size or choice`);
    if (findPart(parts, place)) throw httpError(400, 'Enter each size and choice once');
    parts.push({ ...place, lines: readLines(part.lines, known) });
  }
  const filled = parts.filter((p) => p.lines.length);
  if (filled.length) await Recipe.findOneAndUpdate({ product: product._id }, { $set: { parts: filled } }, { upsert: true });
  else await Recipe.deleteOne({ product: product._id });
  await recordAudit(actor, 'stock.recipe', `${filled.length ? 'Changed' : 'Removed'} the recipe of "${product.name}"`, { entity: 'product', entityId: product._id });
  return { parts: filled };
});

/** Every dish with its recipe. `costs`: also what it costs, for the owner. */
const listRecipes = async ({ costs }) => {
  const [products, recipes, ingredients] = await Promise.all([
    Product.find({}).select('name category price hasVariants variants variationGroups').sort({ name: 1 }).lean(), Recipe.find({}).lean(), loadIngredients(),
  ]);
  const saved = new Map(recipes.map((r) => [String(r.product), r.parts]));
  return products.map((product) => ({
    product: product._id, name: product.name, category: product.category,
    parts: partsOf(product).map((place) => {
      const lines = findPart(saved.get(String(product._id)) || [], place)?.lines || [];
      return {
        ...place,
        lines: lines.map((l) => ({ ingredient: l.ingredient, name: ingredients.get(String(l.ingredient))?.name, unit: ingredients.get(String(l.ingredient))?.unit, quantity: exact(l.quantity) })),
        ...(costs && { cost: costOf(lines, ingredients) }),
      };
    }),
  }));
};

/** What one portion costs at today's average prices, or null. */
const recipeCosts = async () => {
  const dishes = await listRecipes({ costs: true });
  const byDish = new Map(dishes.map((d) => [String(d.product), d.parts]));
  return (product, size) => findPart((byDish.get(String(product)) || []).filter(isDish), { size })?.cost ?? null;
};

module.exports = { useIngredients, returnIngredients, saveRecipe, listRecipes, recipeCosts, loadUses };
