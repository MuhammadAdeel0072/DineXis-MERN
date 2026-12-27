// Suppliers, orders to them, and what arrived. Paying one is a normal expense,
// so the drawer, the closing and the profit need nothing extra.
const mongoose = require('mongoose');
const Supplier = require('../models/Supplier');
const PurchaseOrder = require('../models/PurchaseOrder');
const Purchase = require('../models/Purchase');
const Ingredient = require('../models/Ingredient');
const Expense = require('../models/Expense');
const { receive, undoReceive, announceLow, once, readQuantity, exact, clean, keyOf } = require('./ingredientService');
const { recordExpense } = require('./expenseService');
const { nextNumber } = require('./numberService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { readAmount, round } = require('./money');

const byId = (a, b) => (String(a.ingredient) < String(b.ingredient) ? -1 : 1);

// --- Suppliers ---

const readSupplier = (body, saved = {}) => {
  const name = clean(body.name ?? saved.name, 120);
  if (name.length < 2) throw httpError(400, 'Enter the name of the supplier');
  const inUse = body.inUse ?? saved.inUse ?? true;
  if (typeof inUse !== 'boolean') throw httpError(400, 'inUse must be true or false');
  return {
    name, key: keyOf(name), inUse,
    phone: clean(body.phone ?? saved.phone, 40) || undefined,
    note: clean(body.note ?? saved.note, 300) || undefined,
    owedBefore: body.owedBefore === undefined ? saved.owedBefore || 0 : readAmount(body.owedBefore, 'Enter what was already owed', { zero: true }),
  };
};
const nameTaken = (error) => { throw error.code === 11000 ? httpError(409, 'There is already a supplier with this name') : error; };

const findSupplier = async (id) => {
  const supplier = mongoose.isValidObjectId(id) && await Supplier.findById(id);
  if (!supplier) throw httpError(404, 'Supplier not found');
  return supplier;
};

const addSupplier = (body, actor) => runInTransaction(async () => {
  const [supplier] = await Supplier.create([readSupplier(body)]);
  await recordAudit(actor, 'purchase.supplier', `Added the supplier "${supplier.name}"${supplier.owedBefore ? `, already owed Rs ${supplier.owedBefore}` : ''}`, { entity: 'supplier', entityId: supplier._id });
  return supplier;
}).catch(nameTaken);

const editSupplier = (id, body, actor) => runInTransaction(async () => {
  const supplier = await findSupplier(id);
  const before = supplier.owedBefore;
  supplier.set(readSupplier(body, supplier));
  await supplier.save();
  await recordAudit(actor, 'purchase.supplier', `Changed the supplier "${supplier.name}"${before === supplier.owedBefore ? '' : `: owed from before is Rs ${supplier.owedBefore}, was Rs ${before}`}`, { entity: 'supplier', entityId: supplier._id });
  return supplier;
}).catch(nameTaken);

const sums = async (Model, match, id, amount) => new Map((await Model.aggregate([
  { $match: match }, { $group: { _id: id, sum: { $sum: amount } } },
])).map((r) => [String(r._id), r.sum]));

const listSuppliers = async () => {
  const [suppliers, bought, paid] = await Promise.all([
    Supplier.find({}).sort({ name: 1 }).lean(),
    sums(Purchase, { cancelledAt: null }, '$supplier', '$total'),
    sums(Expense, { supplierRecord: { $exists: true }, voidedAt: null }, '$supplierRecord', '$amount'),
  ]);
  // Less than zero: paid ahead.
  return suppliers.map((s) => ({ ...s, owed: round(s.owedBefore + (bought.get(String(s._id)) || 0) - (paid.get(String(s._id)) || 0)) }));
};
/** What is still to pay to all suppliers; money paid ahead to one does not lower it. */
const owedToSuppliers = async () => round((await listSuppliers()).reduce((sum, s) => sum + Math.max(s.owed, 0), 0));

const viewSupplier = async (id) => {
  const { _id } = await findSupplier(id);
  const [all, purchases, payments] = await Promise.all([
    listSuppliers(),
    Purchase.find({ supplier: _id }).sort({ _id: -1 }).limit(50).lean(),
    Expense.find({ supplierRecord: _id }).sort({ _id: -1 }).limit(50).select('amount date day paidFrom reference voidedAt').lean(),
  ]);
  return { supplier: all.find((s) => s._id.equals(_id)), purchases, payments };
};

const paySupplier = async (id, body, actor) => {
  const supplier = await findSupplier(id);
  return recordExpense({
    title: `Paid ${supplier.name}`.slice(0, 120), category: 'Ingredients', supplier: supplier.name, supplierRecord: supplier._id,
    amount: readAmount(body.amount, 'Enter the amount'), paidFrom: body.paidFrom, reference: clean(body.reference, 100) || undefined,
  }, { actor, requestId: clean(body.requestId, 100), day: clean(body.day, 10) });
};

// --- Orders and deliveries ---

/** Lines with the name and unit of each ingredient. */
const readLines = async (wanted, extra = () => ({})) => {
  if (!Array.isArray(wanted) || !wanted.length || wanted.length > 200) throw httpError(400, 'Add at least one ingredient');
  const lines = [];
  for (const line of wanted) {
    const ingredient = mongoose.isValidObjectId(line?.ingredient) && await Ingredient.findById(line.ingredient).lean();
    if (!ingredient) throw httpError(400, 'Choose the ingredients from the list');
    if (!ingredient.inUse) throw httpError(400, `"${ingredient.name}" is no longer used`);
    if (lines.some((l) => l.ingredient.equals(ingredient._id))) throw httpError(400, `"${ingredient.name}" is entered twice`);
    lines.push({ ingredient: ingredient._id, name: ingredient.name, unit: ingredient.unit, quantity: readQuantity(line.quantity, `Enter how much "${ingredient.name}"`), ...extra(line, ingredient) });
  }
  return lines;
};
const activeSupplier = async (id) => {
  const supplier = await findSupplier(id);
  if (!supplier.inUse) throw httpError(409, `"${supplier.name}" is no longer used`);
  return supplier;
};

const placeOrder = (body, actor) => once(PurchaseOrder, actor, body.requestId, async (requestKey) => {
  const supplier = await activeSupplier(body.supplier);
  const lines = await readLines(body.lines);
  const [order] = await PurchaseOrder.create([{
    number: `PO-${String(await nextNumber('purchaseOrder')).padStart(4, '0')}`, supplier: supplier._id, lines, note: clean(body.note, 300) || undefined, by: actor._id, requestKey,
  }]);
  await recordAudit(actor, 'purchase.ordered', `Ordered ${order.number} from "${supplier.name}"`, { entity: 'purchaseOrder', entityId: order._id });
  return order;
});

const OPEN = ['ordered', 'part_received'];
const openOrder = async (id) => {
  const order = mongoose.isValidObjectId(id) && await PurchaseOrder.findById(id);
  if (!order) throw httpError(404, 'Order not found');
  if (!OPEN.includes(order.status)) throw httpError(409, `${order.number} is already ${order.status === 'cancelled' ? 'cancelled' : 'finished'}`);
  return order;
};
const cameSoFar = (order, purchase, sign) => {
  for (const line of purchase.lines) {
    const wanted = order.lines.find((l) => l.ingredient.equals(line.ingredient));
    if (wanted) wanted.received = exact(wanted.received + sign * line.quantity);
  }
};

const receivePurchase = async (body, actor) => {
  if (body.complete !== undefined && typeof body.complete !== 'boolean') throw httpError(400, 'complete must be true or false');
  const purchase = await once(Purchase, actor, body.requestId, async (requestKey) => {
    const supplier = await activeSupplier(body.supplier);
    const lines = await readLines(body.lines, (line, { name }) => ({ total: readAmount(line.total, `Enter what "${name}" cost`, { zero: true }) }));
    const bought = new Purchase({
      supplier: supplier._id, lines, total: round(lines.reduce((sum, l) => sum + l.total, 0)), billNumber: clean(body.billNumber, 100) || undefined, by: actor._id, requestKey,
    });
    if (body.order) {
      const order = await openOrder(body.order);
      if (!order.supplier.equals(supplier._id)) throw httpError(400, `${order.number} is for another supplier`);
      cameSoFar(order, bought, 1);
      order.status = body.complete || order.lines.every((l) => l.received >= l.quantity) ? 'received' : 'part_received';
      await order.save();
      bought.order = order._id;
    }
    await bought.save();
    for (const line of [...lines].sort(byId)) await receive(line.ingredient, line.quantity, line.total, { purchase: bought._id, by: actor._id });
    await recordAudit(actor, 'purchase.received', `Received goods for Rs ${bought.total} from "${supplier.name}"`, { entity: 'purchase', entityId: bought._id, details: { billNumber: bought.billNumber } });
    return bought;
  });
  announceLow();
  return purchase;
};

const readReason = (reason) => {
  if (clean(reason, 300).length < 3) throw httpError(400, 'Please give a reason');
  return clean(reason, 300);
};

const cancelPurchase = async (id, body, actor) => {
  const reason = readReason(body.reason);
  const saved = await runInTransaction(async () => {
    const purchase = mongoose.isValidObjectId(id) && await Purchase.findById(id);
    if (!purchase) throw httpError(404, 'Delivery not found');
    if (purchase.cancelledAt) throw httpError(409, 'This delivery was already cancelled');
    Object.assign(purchase, { cancelledAt: new Date(), cancelledBy: actor._id, cancelReason: reason });
    await purchase.save();
    for (const line of [...purchase.lines].sort(byId)) await undoReceive(line.ingredient, line.quantity, line.total, { purchase: purchase._id, by: actor._id, reason });
    const order = purchase.order && await PurchaseOrder.findById(purchase.order);
    if (order) {
      cameSoFar(order, purchase, -1);
      order.status = order.lines.some((l) => l.received > 0) ? 'part_received' : 'ordered';
      await order.save();
    }
    await recordAudit(actor, 'purchase.cancelled', `Cancelled a delivery of Rs ${purchase.total}: ${reason}`, { entity: 'purchase', entityId: purchase._id });
    return purchase;
  });
  announceLow();
  return saved;
};

/** Nothing more will come: cancelled if nothing did, otherwise finished. */
const endOrder = (id, body, actor) => runInTransaction(async () => {
  const reason = readReason(body.reason);
  const order = await openOrder(id);
  order.status = order.status === 'ordered' ? 'cancelled' : 'received';
  order.endReason = reason;
  await order.save();
  await recordAudit(actor, 'purchase.ended', `${order.status === 'cancelled' ? 'Cancelled' : 'Closed'} ${order.number}: ${reason}`, { entity: 'purchaseOrder', entityId: order._id });
  return order;
});

module.exports = {
  addSupplier, editSupplier, listSuppliers, viewSupplier, paySupplier, owedToSuppliers, placeOrder, receivePurchase, cancelPurchase, endOrder,
};
