// A restaurant with two years of trading, for measuring. Made-up people only.
//   MONGO_URI=mongodb://127.0.0.1:27317/dinexis_load node ops/load/seed.js [orders] [customers]
// Refuses any database that is not on this computer, and any that is not empty.
const path = require('node:path');
const server = path.join(__dirname, '../../server');
const need = (name) => require(require.resolve(name, { paths: [server] }));
need('./scripts/requireLocalDatabase')();
const mongoose = need('mongoose');
const bcrypt = need('bcrypt');

const ORDERS = Number(process.argv[2]) || 200000;
const CUSTOMERS = Number(process.argv[3]) || 20000;
const DAYS = 730;
const DAY = 24 * 3600 * 1000;
const PASSWORD = 'load-test-only-1';

// The same data every time.
let state = 42;
const random = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const whole = (from, to) => from + Math.floor(random() * (to - from + 1));
const pick = (list) => list[Math.floor(random() * list.length)];
const id = () => new mongoose.Types.ObjectId();
const round = (n) => Math.round(n * 100) / 100;

const main = async () => {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
  const M = Object.fromEntries(['User', 'Staff', 'Product', 'Order', 'Payment', 'Ingredient', 'Recipe', 'DishUse', 'IngredientMovement', 'LoyaltyTransaction', 'AuditLog', 'Notification', 'Expense'].map((name) => { try { return [name, need(`./models/${name === 'LoyaltyTransaction' ? 'Loyalty' : name}`)]; } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; return [name, null]; } }));
  if (await M.Order.countDocuments()) throw new Error('This database already has orders');
  const put = (model, docs) => (docs.length ? model.collection.insertMany(docs, { ordered: false }) : null);
  const now = Date.now();
  const started = Date.now();

  const hash = await bcrypt.hash(PASSWORD, 10);
  const person = (role, n) => ({ _id: id(), firstName: `${role[0].toUpperCase()}${role.slice(1)}`, lastName: `Number${n}`, email: `${role}${n}@load.test`, password: hash, role, isActive: true, tokenVersion: 0, walletBalance: 0, loyaltyPoints: 0, loyaltyTier: 'Bronze', emailUpdates: false, isOnboarded: true, addresses: [], favorites: [], createdAt: new Date(now - DAYS * DAY), updatedAt: new Date(now - DAYS * DAY) });
  const staff = [['admin', 2], ['manager', 2], ['cashier', 4], ['waiter', 6], ['chef', 4], ['rider', 6]].flatMap(([role, count]) => Array.from({ length: count }, (_, i) => person(role, i + 1)));
  await put(M.User, staff);
  await put(M.Staff, staff.map((s, i) => ({ _id: id(), name: `${s.firstName} ${s.lastName}`, email: s.email, phone: `0300${String(1000000 + i)}`, role: s.firstName, status: 'Active', isAvailable: true, joiningDate: s.createdAt, createdAt: s.createdAt, updatedAt: s.createdAt })));
  const chefs = staff.filter((s) => s.role === 'chef'); const riders = staff.filter((s) => s.role === 'rider'); const cashiers = staff.filter((s) => s.role === 'cashier');
  const customers = Array.from({ length: CUSTOMERS }, (_, i) => ({ ...person('customer', i + 1), phoneNumber: `0321${String(1000000 + i)}`, addresses: [{ _id: id(), label: 'Home', street: `House ${i}`, area: 'Test Town', city: 'Lahore', isDefault: true }] }));

  const ingredients = Array.from({ length: 40 }, (_, i) => ({ _id: id(), name: `Ingredient ${i + 1}`, key: `ingredient ${i + 1}`, unit: 'g', quantity: 1e9, cost: 0.5, inUse: true, changes: 0, createdAt: new Date(now - DAYS * DAY), updatedAt: new Date() }));
  if (M.Ingredient) await put(M.Ingredient, ingredients);
  const products = Array.from({ length: 80 }, (_, i) => ({ _id: id(), name: `Dish ${i + 1}`, image: 'https://images.example.test/dish.jpg', description: 'A dish for measuring', category: `Category ${1 + (i % 8)}`, price: 200 + (i % 20) * 90, trackStock: i % 10 === 0, countInStock: i % 10 === 0 ? 100000 : 0, lowStockThreshold: 10, isAvailable: true, preparationTime: 15, variants: [], variationGroups: [], tags: [], dietaryInfo: [], createdAt: new Date(now - DAYS * DAY), updatedAt: new Date(now - DAYS * DAY) }));
  await put(M.Product, products);
  const uses = new Map(products.map((p) => [p, { _id: id(), product: p._id, lines: Array.from({ length: 3 }, (_, k) => ({ ingredient: ingredients[(products.indexOf(p) * 3 + k) % 40]._id, quantity: 100 })), foodCost: round(p.price * 0.35), createdAt: p.createdAt }]));
  await put(M.DishUse, [...uses.values()]);
  await put(M.Recipe, products.map((p) => ({ _id: id(), product: p._id, parts: [{ lines: uses.get(p).lines }], createdAt: p.createdAt, updatedAt: p.createdAt })));

  // Weekends and evenings are busier, and the second year is busier than the first.
  const times = Array.from({ length: ORDERS }, () => { const day = Math.floor(DAYS * (1 - Math.sqrt(random()))); return now - day * DAY - (random() < 0.7 ? whole(0, 5 * 3600) : whole(0, 12 * 3600)) * 1000; }).sort((a, b) => a - b);
  // Cash older than a day has reached a drawer, as it does in a restaurant that closes its days.
  const cashIn = new Map([...riders, ...cashiers].map((s) => [s, id()]));
  const pending = { orders: [], payments: [], moves: [], points: [], audit: [], notes: [] };
  const flush = async () => { await Promise.all([put(M.Order, pending.orders), put(M.Payment, pending.payments), put(M.IngredientMovement, pending.moves), put(M.LoyaltyTransaction, pending.points), put(M.AuditLog, pending.audit), put(M.Notification, pending.notes)]); for (const key of Object.keys(pending)) pending[key] = []; };

  for (let i = 0; i < ORDERS; i += 1) {
    const at = new Date(times[i]); const later = (minutes) => new Date(Math.min(times[i] + minutes * 60000, now));
    const counter = random() < 0.35; const kind = counter ? 'dine-in' : (random() < 0.8 ? 'delivery' : 'pickup');
    const customer = counter ? null : customers[Math.floor(CUSTOMERS * random() ** 2)]; // some come often
    const dishes = [...new Set(Array.from({ length: whole(1, 4) }, () => pick(products)))];
    const items = dishes.map((p) => ({ _id: id(), name: p.name, qty: whole(1, 3), image: p.image, price: p.price, product: p._id, status: 'served', round: 1, ingredientUse: uses.get(p)._id, stockTaken: p.trackStock, selectedOptions: [] }));
    const itemsPrice = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const method = random() < 0.6 ? 'cash' : pick(['EasyPaisa', 'JazzCash', 'Bank']);
    const taxPrice = round(itemsPrice * (method === 'cash' ? 0.16 : 0.05)); const shippingPrice = kind === 'delivery' ? 150 : 0;
    const totalPrice = round(itemsPrice + taxPrice + shippingPrice);
    const open = i >= ORDERS - 25; const cancelled = !open && random() < 0.04; const refunded = !open && !cancelled && random() < 0.01;
    const status = open ? pick(['RECEIVED', 'PREPARING', 'READY_FOR_DELIVERY']) : (cancelled ? 'CANCELLED' : 'DELIVERED');
    const paid = !open && !cancelled; const by = pick(cashiers); const chef = pick(chefs); const rider = kind === 'delivery' && !open && !cancelled ? pick(riders) : null;
    const _id = new mongoose.Types.ObjectId(Math.floor(times[i] / 1000).toString(16) + id().toString().slice(8)); // as if made then
    const steps = open ? ['RECEIVED'] : (cancelled ? ['RECEIVED', 'CANCELLED'] : ['RECEIVED', 'PREPARING', 'READY_FOR_DELIVERY', ...(rider ? ['ASSIGNED', 'ACCEPTED', 'PICKED_UP'] : []), 'DELIVERED']);
    pending.orders.push({
      _id, ...(customer && { user: customer._id }), source: counter ? 'counter' : 'online', orderItems: items, orderType: kind, requestKey: `load-${i}`, priority: 'normal', orderNumber: `L${100000 + i}`, ...(paid && { receiptNumber: `R${100000 + i}` }),
      shippingAddress: customer ? { fullName: `${customer.firstName} ${customer.lastName}`, phoneNumber: customer.phoneNumber, address: customer.addresses[0].street, city: 'Lahore', country: 'Pakistan' } : { fullName: 'Guest', country: 'Pakistan' },
      paymentMethod: method === 'cash' ? 'cod' : method, itemsPrice, taxPrice, shippingPrice, totalPrice, isPaid: paid, ...(paid && { paidAt: later(45), paidAmount: totalPrice, paidTax: taxPrice }),
      paymentStatus: paid ? (refunded ? 'refunded' : 'verified') : 'unpaid', refundedAmount: refunded ? totalPrice : 0, stockOnItems: true, status,
      statusHistory: steps.map((name, k) => ({ _id: id(), status: name, timestamp: later(k * 7), role: 'admin' })), chef: chef._id, ...(rider && { rider: rider._id, riderName: 'Rider', assignedAt: later(20), deliveredAt: later(45), codAmount: method === 'cash' ? totalPrice : 0, codCollected: method === 'cash' }),
      ...(status === 'DELIVERED' && { deliveredAt: later(45), readyAt: later(15) }), prepTime: 15, estimatedPrepTime: 20, isSubscriptionOrder: false, loyaltyPointsEarned: paid && customer ? Math.floor(itemsPrice / 100) : 0, deliveryFailures: [], rounds: [], createdAt: at, updatedAt: later(45), __v: 0,
    });
    if (paid) {
      pending.payments.push({ _id: id(), order: _id, method, amount: totalPrice, tax: taxPrice, status: refunded ? 'refunded' : 'verified', live: !refunded, part: 1, paidAt: later(45), verifiedBy: by._id, collectedBy: rider && method === 'cash' ? rider._id : by._id, ...(method === 'cash' && now - times[i] > DAY && (rider ? { settlement: cashIn.get(rider) } : { shift: cashIn.get(by) })), refundedAmount: refunded ? totalPrice : 0, ...(method !== 'cash' && { reference: `T${i}`, referenceKey: `T${i}` }), refunds: refunded ? [{ _id: id(), amount: totalPrice, tax: taxPrice, reason: 'Cold food', method: 'cash', at: later(90), by: by._id, requestKey: `back-${i}` }] : [], createdAt: at, updatedAt: later(45), __v: 0 });
      pending.audit.push({ _id: id(), actor: by._id, actorName: 'Cashier', actorRole: 'cashier', action: 'payment.verified', summary: `Payment for L${100000 + i}`, entity: 'Order', entityId: String(_id), createdAt: later(45) });
    }
    if (!cancelled) {
      const taken = new Map();
      for (const item of items) for (const line of uses.get(dishes.find((p) => p._id === item.product)).lines) taken.set(line.ingredient, (taken.get(line.ingredient) || 0) + line.quantity * item.qty);
      for (const [ingredient, quantity] of taken) pending.moves.push({ _id: id(), ingredient, name: 'Ingredient', unit: 'g', type: 'used', quantity, change: -quantity, balanceAfter: 1e9, value: round(quantity * 0.5), order: _id, batch: '1', createdAt: at });
    }
    if (paid && customer) {
      const points = Math.floor(itemsPrice / 100); customer.loyaltyPoints += points; customer.loyaltyEarned = customer.loyaltyPoints;
      if (points) pending.points.push({ _id: id(), user: customer._id, type: 'earned', points, balance: customer.loyaltyPoints, left: points, key: `earned:${_id}`, description: 'Points for an order', order: _id, transactionDate: later(45), createdAt: later(45), updatedAt: later(45) });
      pending.notes.push({ _id: id(), user: customer._id, order: _id, kind: 'order', title: 'Your order was delivered', body: '', told: true, email: 'none', tries: 0, createdAt: later(45), updatedAt: later(45) });
    }
    if (pending.orders.length === 2000) await flush();
  }
  await flush();
  for (let i = 0; i < CUSTOMERS; i += 5000) await put(M.User, customers.slice(i, i + 5000));
  if (M.Expense) await put(M.Expense, Array.from({ length: 4000 }, (_, i) => ({ _id: id(), title: `Expense ${i}`, amount: whole(500, 20000), category: 'Other', paidFrom: 'other_cash', date: new Date(now - random() * DAYS * DAY), createdAt: new Date(), updatedAt: new Date() })));

  // Indexes last: it is several times faster.
  for (const model of Object.values(mongoose.models)) await model.createIndexes();

  // A few of each must be what the app itself would accept.
  for (const name of ['User', 'Product', 'Order', 'Payment', 'IngredientMovement', 'LoyaltyTransaction', 'AuditLog', 'Notification']) for (const doc of await M[name].aggregate([{ $sample: { size: 20 } }])) await M[name].hydrate(doc).validate();
  for (const [name, model] of Object.entries(M)) if (model) console.log(`${name.padEnd(20)} ${await model.estimatedDocumentCount()}`);
  console.log(`Made in ${Math.round((Date.now() - started) / 1000)} s. Everyone's password is ${PASSWORD}`);
  await mongoose.disconnect();
};
main().catch((error) => { console.error(error.message); process.exit(1); });
