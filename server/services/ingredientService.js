// The only code that changes how much of an ingredient there is. Everything
// here that writes runs inside a transaction and leaves an IngredientMovement.
const mongoose = require('mongoose');
const Ingredient = require('../models/Ingredient');
const IngredientMovement = require('../models/IngredientMovement');
const StockCount = require('../models/StockCount');
const Purchase = require('../models/Purchase');
const Recipe = require('../models/Recipe');
const { WASTE_CAUSES } = require('../models/IngredientMovement');
const { emitEvent } = require('./socketService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const UNITS = ['g', 'ml', 'piece'];
const MOST = 1000000000;
const keyOf = (name) => name.toLowerCase().replace(/\s+/g, ' ');
const exact = (quantity) => Math.round(quantity * 1000) / 1000; // thousandths, so sums stay clean
const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const readQuantity = (value, message, { zero = false } = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MOST || (!zero && exact(value) === 0)) throw httpError(400, message);
  return exact(value);
};
/** "2.5 kg" */
const amountText = (quantity, unit) => {
  if (unit === 'piece') return `${quantity} ${quantity === 1 ? 'piece' : 'pieces'}`;
  return Math.abs(quantity) >= 1000 ? `${exact(quantity / 1000)} ${unit === 'g' ? 'kg' : 'litres'}` : `${quantity} ${unit}`;
};
const valueOf = (quantity, cost) => (cost === null || cost === undefined ? null : round(quantity * cost));
const isLow = ({ lowAt, quantity }) => typeof lowAt === 'number' && quantity <= lowAt;

/**
 * Run `work` once for this tap. The same request sent again, even at the same
 * moment, gets the first result.
 */
const once = async (Model, actor, requestId, work) => {
  const requestKey = clean(requestId, 100) ? `${actor._id}:${clean(requestId, 100)}` : undefined;
  const existing = () => (requestKey ? Model.findOne({ requestKey }) : null);
  const first = await existing();
  if (first) return first;
  try {
    return await runInTransaction(() => work(requestKey));
  } catch (error) {
    const other = await existing();
    if (other) return other;
    throw error;
  }
};

/** Load an ingredient so that nobody else can change it until we are done. */
const lockIngredient = async (id) => {
  const ingredient = mongoose.isValidObjectId(id) && await Ingredient.findOneAndUpdate({ _id: id }, { $inc: { changes: 1 } }, { returnDocument: 'after' });
  if (!ingredient) throw httpError(404, 'Ingredient not found');
  return ingredient;
};

const saveLevel = (ingredient) => {
  if (!isLow(ingredient)) { ingredient.lowSince = undefined; ingredient.lowTold = undefined; }
  else ingredient.lowSince ||= new Date();
  return ingredient.save();
};

/** Write a movement and the new amount of a locked ingredient. */
const move = async (ingredient, type, quantity, change, extra = {}) => {
  ingredient.quantity = exact(ingredient.quantity + change);
  await saveLevel(ingredient);
  const [movement] = await IngredientMovement.create([{
    ingredient: ingredient._id, name: ingredient.name, unit: ingredient.unit, type, quantity, change,
    balanceAfter: ingredient.quantity, value: valueOf(quantity, ingredient.cost), ...extra,
  }]);
  return movement;
};

/** Goods for `total` rupees. Stock that was already there keeps its share of the price. */
const receive = async (id, quantity, total, extra) => {
  const ingredient = await lockIngredient(id);
  const before = Math.max(ingredient.quantity, 0);
  ingredient.cost = ingredient.cost === null ? total / quantity : (before * ingredient.cost + total) / (before + quantity);
  await move(ingredient, 'received', quantity, quantity, { ...extra, value: total });
};

/** Take a wrong delivery out again, with what it did to the average price. */
const undoReceive = async (id, quantity, total, extra) => {
  const ingredient = await lockIngredient(id);
  const after = ingredient.quantity - quantity;
  const worth = ingredient.quantity * ingredient.cost - total;
  if (after > 0 && worth > 0) ingredient.cost = Number((worth / after).toPrecision(12));
  await move(ingredient, 'undone', quantity, -quantity, { ...extra, value: total });
};

// --- What orders take and give back ---

/** `amounts`: ingredient id -> quantity. Always in the same order, so two orders never wait for each other. */
const forOrder = async (type, amounts, extra) => {
  for (const [id, quantity] of [...amounts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!exact(quantity)) continue;
    const change = { used: -1, returned: 1, waste: 0 }[type] * exact(quantity);
    await move(await lockIngredient(id), type, exact(quantity), change, extra);
  }
};

/** Tell managers about each new shortage once. Call after the change is saved. */
const announceLow = async () => {
  try {
    for (;;) {
      const low = await Ingredient.findOneAndUpdate({ lowSince: { $exists: true }, lowTold: { $ne: true }, inUse: true }, { $set: { lowTold: true } });
      if (!low) return;
      emitEvent('admin', 'inventoryAlert', {
        id: low._id, name: low.name, currentStock: amountText(low.quantity, low.unit), status: low.quantity <= 0 ? 'out-of-stock' : 'low-stock',
      });
    }
  } catch (error) {
    console.error('Could not announce low stock:', error.message);
  }
};

// --- The list ---

const nameTaken = (error) => { throw error.code === 11000 && error.keyPattern?.key ? httpError(409, 'There is already an ingredient with this name') : error; };
const readName = (value) => {
  if (!clean(value, 80)) throw httpError(400, 'Enter the name of the ingredient');
  return clean(value, 80);
};
const readLowAt = (value) => (value === null || value === undefined ? null : readQuantity(value, 'Enter the amount to warn at', { zero: true }));

const addIngredient = (body, actor) => runInTransaction(async () => {
  const name = readName(body.name);
  if (!UNITS.includes(body.unit)) throw httpError(400, 'Choose grams, millilitres or pieces');
  const quantity = body.quantity === undefined ? 0 : readQuantity(body.quantity, 'Enter how much there is now', { zero: true });
  const known = body.cost !== undefined && body.cost !== null;
  const total = known ? readQuantity(body.cost, 'Enter what this amount cost', { zero: true }) : null;
  if (known && !quantity) throw httpError(400, 'Enter how much there is before its cost');
  const ingredient = new Ingredient({ name, key: keyOf(name), unit: body.unit, lowAt: readLowAt(body.lowAt), cost: known ? total / quantity : null });
  if (quantity) await move(ingredient, 'opening', quantity, quantity, { by: actor._id });
  else await saveLevel(ingredient);
  await recordAudit(actor, 'stock.added', `Added the ingredient "${name}"${quantity ? ` with ${amountText(quantity, ingredient.unit)}` : ''}`, { entity: 'ingredient', entityId: ingredient._id });
  return ingredient;
}).catch(nameTaken);

const editIngredient = (id, body, actor) => runInTransaction(async () => {
  const ingredient = await lockIngredient(id);
  if (body.name !== undefined) { ingredient.name = readName(body.name); ingredient.key = keyOf(ingredient.name); }
  if (body.lowAt !== undefined) ingredient.lowAt = readLowAt(body.lowAt);
  if (body.inUse !== undefined) {
    if (typeof body.inUse !== 'boolean') throw httpError(400, 'inUse must be true or false');
    if (!body.inUse && await Recipe.exists({ 'parts.lines.ingredient': ingredient._id })) throw httpError(409, `"${ingredient.name}" is in a recipe. Take it out there first.`);
    ingredient.inUse = body.inUse;
  }
  await saveLevel(ingredient);
  await recordAudit(actor, 'stock.changed', `Changed the ingredient "${ingredient.name}"${ingredient.inUse ? '' : ': no longer used'}`, { entity: 'ingredient', entityId: ingredient._id, details: { lowAt: ingredient.lowAt } });
  return ingredient;
}).catch(nameTaken);

/** The last real price of each ingredient and who sold it. */
const lastPrices = async () => new Map((await Purchase.aggregate([
  { $match: { cancelledAt: null } }, { $sort: { _id: 1 } }, { $unwind: '$lines' },
  { $group: { _id: '$lines.ingredient', price: { $last: { $divide: ['$lines.total', '$lines.quantity'] } }, supplier: { $last: '$supplier' } } },
  { $lookup: { from: 'suppliers', localField: 'supplier', foreignField: '_id', as: 'from' } },
])).map((p) => [String(p._id), { price: p.price, supplier: p.from[0]?.name, supplierId: p.supplier }]));

const listIngredients = async ({ prices: withPrices }) => {
  const [all, prices] = await Promise.all([Ingredient.find({}).sort({ name: 1 }).lean(), withPrices ? lastPrices() : new Map()]);
  const ingredients = all.map((i) => {
    const last = prices.get(String(i._id));
    return {
      _id: i._id, name: i.name, unit: i.unit, quantity: i.quantity, lowAt: i.lowAt, isLow: isLow(i), inUse: i.inUse,
      ...(withPrices && {
        averageCost: i.cost, value: valueOf(Math.max(i.quantity, 0), i.cost),
        lastPrice: last?.price ?? null, lastSupplier: last?.supplier ?? null, lastSupplierId: last?.supplierId ?? null,
      }),
    };
  });
  return { ingredients, ...(withPrices && { totalValue: round(ingredients.reduce((sum, i) => sum + (i.value || 0), 0)) }) };
};

const viewIngredient = async (id) => {
  const ingredient = mongoose.isValidObjectId(id) && await Ingredient.findById(id).lean();
  if (!ingredient) throw httpError(404, 'Ingredient not found');
  const bought = await Purchase.find({ 'lines.ingredient': ingredient._id, cancelledAt: null }).sort({ _id: -1 }).limit(20).populate('supplier', 'name').lean();
  return {
    ingredient,
    prices: bought.map((p) => {
      const line = p.lines.find((l) => l.ingredient.equals(ingredient._id));
      return { at: p.createdAt, supplier: p.supplier?.name, quantity: line.quantity, total: line.total, price: line.total / line.quantity };
    }),
  };
};

// --- Waste and counts ---

const recordWaste = async (body, actor) => {
  const quantity = readQuantity(body.quantity, 'Enter how much was thrown away');
  if (!WASTE_CAUSES.includes(body.cause)) throw httpError(400, 'Choose why it was thrown away');
  const movement = await once(IngredientMovement, actor, body.requestId, async (requestKey) => {
    const ingredient = await lockIngredient(body.ingredient);
    if (quantity > ingredient.quantity) throw httpError(409, `There are only ${amountText(ingredient.quantity, ingredient.unit)} of "${ingredient.name}" on record. Count it first.`);
    return move(ingredient, 'waste', quantity, -quantity, { cause: body.cause, reason: clean(body.note, 300) || undefined, by: actor._id, requestKey });
  });
  announceLow();
  return movement;
};

const recordCount = async (body, actor) => {
  const wanted = Array.isArray(body.lines) ? body.lines : [];
  if (!wanted.length || wanted.length > 500) throw httpError(400, 'Count at least one ingredient');
  const counted = new Map();
  for (const line of wanted) {
    const id = String(line?.ingredient);
    if (counted.has(id)) throw httpError(400, 'Count each ingredient once');
    counted.set(id, readQuantity(line?.quantity, 'Enter how much is there', { zero: true }));
  }
  const saved = await once(StockCount, actor, body.requestId, async (requestKey) => {
    const count = new StockCount({ note: clean(body.note, 300) || undefined, by: actor._id, requestKey });
    const lines = [];
    for (const [id, quantity] of [...counted].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const ingredient = await lockIngredient(id);
      const expected = ingredient.quantity;
      const difference = exact(quantity - expected);
      lines.push({ ingredient: ingredient._id, name: ingredient.name, unit: ingredient.unit, expected, counted: quantity, difference, value: valueOf(difference, ingredient.cost) });
      await move(ingredient, 'count', Math.abs(difference), difference, { count: count._id, reason: count.note, by: actor._id });
    }
    // The costliest gap first; those without a price come last.
    count.lines = lines.sort((a, b) => Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0) || a.name.localeCompare(b.name));
    await count.save();
    await recordAudit(actor, 'stock.counted', `Counted ${lines.length} ${lines.length === 1 ? 'ingredient' : 'ingredients'}`, {
      entity: 'count', entityId: count._id, details: { differences: lines.filter((l) => l.difference).length },
    });
    return count;
  });
  announceLow();
  return saved;
};

/** For a period: what recipes used, what was wasted, and what is unexplained. */
const stockReport = async (range) => {
  const when = range ? { createdAt: { ...(range.start && { $gte: range.start }), ...(range.end && { $lt: range.end }) } } : {};
  const rows = new Map(); const byCause = {};
  let unpriced = 0;
  // Added up by the database: a month can hold a hundred thousand movements.
  const groups = await IngredientMovement.aggregate([
    { $match: when },
    { $group: {
      _id: { ingredient: '$ingredient', type: '$type', cause: '$cause', still: { $eq: [{ $ifNull: ['$change', 0] }, 0] } },
      last: { $max: '$_id' }, name: { $last: '$name' }, unit: { $last: '$unit' }, quantity: { $sum: '$quantity' }, change: { $sum: '$change' }, value: { $sum: '$value' },
      signed: { $sum: { $multiply: [{ $cond: [{ $gt: ['$change', 0] }, 1, { $cond: [{ $lt: ['$change', 0] }, -1, 0] }] }, { $ifNull: ['$value', 0] }] } },
      noValue: { $sum: { $cond: [{ $eq: ['$value', null] }, 1, 0] } },
    } },
    { $sort: { last: 1 } },
  ]);
  for (const { _id: { ingredient, type, cause, still }, ...sums } of groups) {
    const m = { ...sums, type, cause };
    const id = String(ingredient);
    if (!rows.has(id)) rows.set(id, { name: m.name, unit: m.unit, received: 0, used: 0, wasted: 0, wasteValue: 0, difference: 0, differenceValue: 0 });
    const row = rows.get(id);
    row.name = m.name;
    if (m.type === 'received') row.received += m.quantity;
    if (m.type === 'undone') row.received -= m.quantity;
    if (m.type === 'used') row.used += m.quantity;
    if (m.type === 'returned') row.used -= m.quantity;
    if (m.type === 'waste') {
      if (still) row.used -= m.quantity; // cooked for a cancelled order: count it once, as waste
      row.wasted += m.quantity;
      unpriced += m.noValue;
      row.wasteValue += m.value;
      byCause[m.cause] = round((byCause[m.cause] || 0) + m.value);
    }
    if (m.type === 'count') {
      row.difference += m.change;
      if (!still) unpriced += m.noValue;
      row.differenceValue += m.signed;
    }
  }
  const list = [...rows.values()].map((r) => ({
    ...r, received: exact(r.received), used: exact(r.used), wasted: exact(r.wasted), difference: exact(r.difference), wasteValue: round(r.wasteValue), differenceValue: round(r.differenceValue),
  })).sort((a, b) => a.differenceValue - b.differenceValue || b.wasteValue - a.wasteValue || a.name.localeCompare(b.name));
  const sum = (key) => round(list.reduce((total, r) => total + r[key], 0));
  return { rows: list, byCause, wasteValue: sum('wasteValue'), differenceValue: sum('differenceValue'), unpriced };
};

module.exports = {
  addIngredient, editIngredient, listIngredients, viewIngredient, recordWaste, recordCount, stockReport,
  receive, undoReceive, forOrder, announceLow, once, readQuantity, exact, clean, keyOf, UNITS,
};
