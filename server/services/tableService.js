// Tables and the open bills on them. Everything that changes what is on a
// table first writes the table's own record, so of two people acting at once
// one waits for the other and neither loses a dish.
const mongoose = require('mongoose');
const DiningTable = require('../models/DiningTable');
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const { createOrder, changeOrder, fitStatusToItems, withOrderNumber, cleanText } = require('./orderService');
const { priceOrderItems } = require('./pricingService');
const { taxOn } = require('./billRules');
const { retotal, openPayments } = require('./paymentRecordService');
const { takeStock, releaseStock, announceStock } = require('./inventoryService');
const { getSettings } = require('./settingsService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const FINISHED = ['DELIVERED', 'CANCELLED'];
const OPEN = { status: { $nin: FINISHED } };
const keyOf = (number) => number.trim().toLowerCase().replace(/\s+/g, ' ');
const tableName = (table) => `table ${table.number}`;

// --- The list of tables ---

const readTable = (body, saved) => {
  const { number, seats, area, inUse } = { area: '', inUse: true, ...(saved ? saved.toObject() : {}), ...body };
  const clean = cleanText(number, 30);
  if (!clean) throw httpError(400, 'Enter the number or name of the table');
  if (!Number.isInteger(seats) || seats < 1 || seats > 100) throw httpError(400, 'Enter how many seats the table has');
  if (typeof inUse !== 'boolean') throw httpError(400, 'inUse must be true or false');
  return { number: clean, key: keyOf(clean), seats, area: cleanText(area, 60), inUse };
};
const numberTaken = (error) => { throw error.code === 11000 ? httpError(409, 'There is already a table with this number') : error; };

const lockTable = async (id) => {
  const table = mongoose.isValidObjectId(id) && await DiningTable.findOneAndUpdate({ _id: id }, { $inc: { changes: 1 } }, { returnDocument: 'after' });
  if (!table) throw httpError(404, 'Table not found');
  return table;
};
const billsOn = (tableId) => Order.find({ table: tableId, ...OPEN }).sort({ createdAt: 1, _id: 1 });

const assertEmpty = async (table) => {
  if ((await billsOn(table._id)).length) throw httpError(409, `There is still an open bill on ${tableName(table)}`);
  if (await Reservation.exists({ table: table._id, status: { $in: ['Pending', 'Confirmed', 'Seated'] }, endsAt: { $gt: new Date() } })) {
    throw httpError(409, `${table.number} is booked. Move the reservation to another table first.`);
  }
};

const addTable = (body, actor) => runInTransaction(async () => {
  const [table] = await DiningTable.create([readTable(body)]);
  await recordAudit(actor, 'table.added', `Added ${tableName(table)} with ${table.seats} seats`, { entity: 'table', entityId: table._id });
  return table;
}).catch(numberTaken);

const editTable = (id, body, actor) => runInTransaction(async () => {
  const table = await lockTable(id);
  const before = `${table.number}, ${table.seats} seats, ${table.inUse ? 'in use' : 'not in use'}`;
  const next = readTable(body, table);
  if (table.inUse && !next.inUse) await assertEmpty(table);
  table.set(next);
  await table.save();
  await recordAudit(actor, 'table.changed', `Changed table ${before} to ${table.number}, ${table.seats} seats, ${table.inUse ? 'in use' : 'not in use'}`, { entity: 'table', entityId: table._id });
  return table;
}).catch(numberTaken);

const removeTable = (id, actor) => runInTransaction(async () => {
  const table = await lockTable(id);
  await assertEmpty(table);
  await table.deleteOne();
  await recordAudit(actor, 'table.removed', `Removed ${tableName(table)}`, { entity: 'table', entityId: table._id });
});

const summary = (bill) => ({
  _id: bill._id, orderNumber: bill.orderNumber, status: bill.status, totalPrice: bill.totalPrice, paidAmount: bill.paidAmount || 0, isPaid: bill.isPaid,
  paymentStatus: bill.paymentStatus, guests: bill.guests, name: bill.shippingAddress?.fullName, openedAt: bill.createdAt,
  dishes: bill.orderItems.reduce((sum, item) => sum + item.qty, 0),
  ready: bill.orderItems.filter((item) => item.status === 'ready').reduce((sum, item) => sum + item.qty, 0),
});

const byNumber = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Every table and whether it is free now. */
const listTables = async () => {
  const now = new Date();
  const { reservationMinutes } = await getSettings();
  const soon = new Date(now.getTime() + reservationMinutes * 60000);
  const [tables, bills, bookings] = await Promise.all([
    DiningTable.find({}).lean(),
    Order.find({ table: { $exists: true }, ...OPEN }).sort({ createdAt: 1 }).lean(),
    Reservation.find({ table: { $exists: true }, $or: [{ status: 'Seated' }, { status: { $in: ['Pending', 'Confirmed'] }, startsAt: { $lt: soon }, endsAt: { $gt: now } }] })
      .populate('user', 'firstName lastName').sort({ startsAt: 1 }).lean(),
  ]);
  return tables.sort((a, b) => byNumber.compare(a.number, b.number)).map((table) => {
    const on = (list) => list.filter((entry) => String(entry.table) === String(table._id));
    const open = on(bills);
    const booked = on(bookings);
    const seated = booked.find((r) => r.status === 'Seated');
    const next = seated || booked[0];
    const state = !table.inUse ? 'out_of_use' : open.length || seated ? 'occupied' : next ? 'reserved' : 'free';
    return {
      _id: table._id, number: table.number, seats: table.seats, area: table.area, inUse: table.inUse, state,
      bills: open.map(summary),
      reservation: next ? {
        _id: next._id, status: next.status, time: next.reservationTime, guests: next.numberOfGuests,
        name: next.guestName || [next.user?.firstName, next.user?.lastName].filter(Boolean).join(' ') || 'Guest',
      } : null,
    };
  });
};

const viewTable = async (id) => {
  const table = mongoose.isValidObjectId(id) && await DiningTable.findById(id).lean();
  if (!table) throw httpError(404, 'Table not found');
  return { table, bills: await billsOn(table._id).lean() };
};

/** The table a sale at the counter is for. Without any tables set up, its name is enough. */
const findTable = async ({ tableId, tableLabel }) => {
  if (tableId) {
    const table = mongoose.isValidObjectId(tableId) && await DiningTable.findById(tableId);
    if (!table) throw httpError(400, 'Choose a table from the list');
    return table;
  }
  const label = cleanText(tableLabel, 30);
  if (!label) throw httpError(400, 'Enter the table');
  const table = await DiningTable.findOne({ key: keyOf(label) });
  if (!table && await DiningTable.exists({})) throw httpError(400, 'Choose a table from the list');
  return table;
};

// --- Sending dishes ---

const assertNoTransferWaiting = async (bill) => {
  if ((await openPayments(bill)).some((p) => p.status === 'pending')) throw httpError(409, 'A transfer for this bill is waiting to be checked. Check it under Payments first.');
};

const countItems = (bill) => { bill.itemsPrice = round(bill.orderItems.reduce((sum, item) => sum + item.price * item.qty, 0)); };

/** After its dishes changed: the new total, and what the kitchen has to do. */
const refresh = async (bill, actor) => {
  countItems(bill);
  await retotal(bill);
  await fitStatusToItems(bill, actor);
};

const addRound = async (bill, items, { actor, requestKey, settings }) => {
  await assertNoTransferWaiting(bill);
  bill.taxRates ||= settings.taxRates;
  const number = bill.rounds.length + 1;
  const added = items.map((item) => bill.orderItems[bill.orderItems.push({ ...item, round: number }) - 1]);
  const now = new Date();
  bill.rounds.push({ key: requestKey, at: now, by: actor._id });
  bill.lastSentAt = now;
  await takeStock(bill, { actor, items: added, batch: `round-${number}` });
  await refresh(bill, actor);
};

class TableTaken extends Error {}

/**
 * Send dishes for a table to the kitchen. They join the open bill, or start
 * one. `separate`: a bill of its own, for a sale that is paid at once.
 */
const sendToTable = async (tableId, { orderItems, orderId, guests, customerName, phone, note, requestId, separate, within }, actor) => {
  const settings = await getSettings();
  const { items, itemsPrice } = await priceOrderItems(orderItems, settings);
  const requestKey = cleanText(requestId, 100) ? `${actor._id}:${cleanText(requestId, 100)}` : undefined;

  const toOpenBill = () => runInTransaction(async () => {
    const table = await lockTable(tableId);
    const before = requestKey && await Order.findOne({ $or: [{ requestKey }, { 'rounds.key': requestKey }] });
    if (before) return { order: before, created: false, repeated: true };
    if (!table.inUse) throw httpError(409, `${table.number} is not in use`);
    const open = await billsOn(table._id);
    const unpaid = open.filter((bill) => !bill.isPaid);
    const bill = orderId ? open.find((b) => String(b._id) === String(orderId)) : unpaid[0];
    if (orderId && !bill) throw httpError(409, 'That bill is no longer on this table');
    if (!bill) return null;
    if (bill.isPaid) throw httpError(409, 'That bill is already paid. Start a new one.');
    if (!orderId && unpaid.length > 1) throw httpError(409, 'This table has more than one open bill. Choose which one.');
    await addRound(bill, items, { actor, requestKey, settings });
    if (guests && !bill.guests) bill.guests = guests;
    if (note) bill.specialInstructions = [bill.specialInstructions, note].filter(Boolean).join('. ').slice(0, 500);
    await bill.save();
    return { order: bill, created: false };
  });

  for (;;) {
    const sent = separate ? null : await toOpenBill();
    if (sent) {
      if (!sent.repeated) announceStock(items.map((item) => item.product));
      return sent;
    }
    const now = new Date();
    try {
      const { order, created } = await createOrder({
        source: 'counter', orderType: 'dine-in', branch: (await DiningTable.findById(tableId).select('branch').lean())?.branch, table: tableId, tableLabel: '-', guests,
        orderItems: items, itemsPrice, taxPrice: taxOn(itemsPrice, settings.taxRates.cash), shippingPrice: 0,
        totalPrice: itemsPrice + taxOn(itemsPrice, settings.taxRates.cash), taxRates: settings.taxRates,
        rounds: [{ key: requestKey, at: now, by: actor._id }], lastSentAt: now,
        shippingAddress: { fullName: customerName || undefined, phoneNumber: phone || undefined }, specialInstructions: note,
        paymentMethod: 'cod', paymentStatus: 'unpaid', isPaid: false, status: 'RECEIVED',
      }, {
        actor,
        requestId,
        within: async (draft) => {
          const table = await lockTable(tableId);
          if (!table.inUse) throw httpError(409, `${table.number} is not in use`);
          // Someone else opened the bill a moment ago: these dishes join it.
          if (!separate && (await billsOn(tableId)).some((bill) => !bill.isPaid && !bill._id.equals(draft._id))) throw new TableTaken();
          draft.tableLabel = table.number;
          const seated = await Reservation.findOne({ table: tableId, status: 'Seated' }).select('_id').lean();
          if (seated) draft.reservation = seated._id;
          await within?.(draft);
        },
      });
      return { order, created };
    } catch (error) {
      if (!(error instanceof TableTaken)) throw error;
    }
  }
};

// --- Changing bills ---

const onTable = (bill) => {
  if (!bill.table) throw httpError(409, 'This order is not on a table');
  if (FINISHED.includes(bill.status)) throw httpError(409, 'This bill is already finished');
};
/** Money that came in was for these dishes, so they can no longer change. */
const assertNoMoney = async (bill) => {
  if (bill.isPaid || (await openPayments(bill)).length) throw httpError(409, 'Money was already taken for this bill, so its dishes can no longer be changed');
};

const moveBill = (orderId, tableId, actor) => changeOrder(orderId, async (bill) => {
  onTable(bill);
  if (String(bill.table) === String(tableId)) throw httpError(400, 'The bill is already on this table');
  await lockTable(bill.table);
  const table = await lockTable(tableId);
  if (!table.inUse) throw httpError(409, `${table.number} is not in use`);
  if ((await billsOn(table._id)).length) throw httpError(409, `${table.number} has guests. Join the two bills instead.`);
  const from = bill.tableLabel;
  bill.table = table._id;
  bill.tableLabel = table.number;
  if (bill.reservation) await Reservation.updateOne({ _id: bill.reservation, status: 'Seated' }, { $set: { table: table._id, tableNumber: table.number } });
  await recordAudit(actor, 'table.moved', `Moved bill #${bill.orderNumber} from table ${from} to ${table.number}`, { entity: 'order', entityId: bill._id });
});

/** All dishes of one bill go to another. The first one ends without a sale. */
const joinBills = async (orderId, intoId, actor) => {
  let source;
  const { order } = await changeOrder(intoId, async (into) => {
    if (String(orderId) === String(intoId)) throw httpError(400, 'Choose another bill');
    source = mongoose.isValidObjectId(orderId) && await Order.findById(orderId);
    if (!source) throw httpError(404, 'Order not found');
    for (const bill of [source, into]) {
      onTable(bill);
      await lockTable(bill.table);
      await assertNoMoney(bill);
    }
    const first = into.rounds.length;
    into.orderItems.push(...source.orderItems.map((item) => ({ ...item.toObject(), round: item.round + first })));
    into.rounds.push(...source.rounds.map((sent) => sent.toObject()));
    into.guests = (into.guests || 0) + (source.guests || 0) || undefined;
    into.specialInstructions = [into.specialInstructions, source.specialInstructions].filter(Boolean).join('. ').slice(0, 500);
    into.lastSentAt = [into.lastSentAt, source.lastSentAt].filter(Boolean).sort((a, b) => b - a)[0];
    source.orderItems = [];
    source.mergedInto = into._id;
    source.status = 'CANCELLED';
    source.cancelReason = `Joined with #${into.orderNumber}`;
    source.statusHistory.push({ status: 'CANCELLED', timestamp: new Date(), by: actor._id, role: actor.role, reason: source.cancelReason });
    countItems(source);
    source.taxPrice = 0;
    source.totalPrice = 0;
    await source.save();
    await refresh(into, actor);
    await recordAudit(actor, 'table.joined', `Joined bill #${source.orderNumber} (table ${source.tableLabel}) with #${into.orderNumber} (table ${into.tableLabel})`, { entity: 'order', entityId: into._id });
  });
  return { order, source };
};

const readQty = (item, qty) => {
  if (!Number.isInteger(qty) || qty < 1 || qty > item.qty) throw httpError(400, `Choose how many of "${item.name}", up to ${item.qty}`);
  return qty;
};

/** Take `qty` of a dish off a bill; returns the part that was taken. */
const takeOff = (bill, item, qty) => {
  const part = item.toObject();
  if (qty === item.qty) bill.orderItems.pull(item._id);
  else { item.qty -= qty; delete part._id; }
  return { ...part, qty };
};

/** Chosen dishes go to a new bill on the same table, to be paid apart. */
const splitBill = (orderId, wanted, actor) => withOrderNumber(async (orderNumber) => {
  if (!Array.isArray(wanted) || !wanted.length || wanted.length > 100) throw httpError(400, 'Choose the dishes for the new bill');
  const from = mongoose.isValidObjectId(orderId) && await Order.findById(orderId);
  if (!from) throw httpError(404, 'Order not found');
  onTable(from);
  await lockTable(from.table);
  await assertNoMoney(from);
  const parts = wanted.map(({ itemId, qty } = {}) => {
    const item = mongoose.isValidObjectId(itemId) && from.orderItems.id(itemId);
    if (!item) throw httpError(400, 'One of these dishes is no longer on the bill');
    return takeOff(from, item, readQty(item, qty));
  });
  if (!from.orderItems.length) throw httpError(400, 'Leave at least one dish on the first bill');
  const order = new Order({
    ...Object.fromEntries(['branch', 'source', 'orderType', 'table', 'tableLabel', 'reservation', 'shippingAddress', 'specialInstructions', 'taxRates', 'status', 'preparationStartTime', 'readyAt', 'lastSentAt', 'stockOnItems', 'priority']
      .map((key) => [key, from.get(key)])),
    orderNumber, orderItems: parts, shippingPrice: 0, totalPrice: 0, paymentMethod: 'cod', paymentStatus: 'unpaid', isPaid: false,
    rounds: from.rounds.map(({ at, by }) => ({ at, by })), // the keys stay with the first bill
    statusHistory: [{ status: from.status, timestamp: new Date(), by: actor._id, role: actor.role, reason: `Split from #${from.orderNumber}` }],
  });
  await refresh(order, actor);
  await order.save();
  await refresh(from, actor);
  await from.save();
  await recordAudit(actor, 'table.split', `Split ${parts.map((p) => `${p.qty} ${p.name}`).join(', ')} from bill #${from.orderNumber} to #${orderNumber}`, { entity: 'order', entityId: from._id });
  return { order, from };
});

/** Take a dish that was already sent off the bill. The route asks for a manager. */
const removeItem = async (orderId, { itemId, qty, reason }, actor) => {
  if (reason.length < 3) throw httpError(400, 'Please give a reason');
  const { order, product } = await changeOrder(orderId, async (bill) => {
    onTable(bill);
    await lockTable(bill.table);
    await assertNoMoney(bill);
    const item = mongoose.isValidObjectId(itemId) && bill.orderItems.id(itemId);
    if (!item) throw httpError(404, 'This dish is no longer on the bill');
    readQty(item, qty);
    if (bill.orderItems.length === 1 && qty === item.qty) throw httpError(409, 'This is the last dish. Cancel the bill instead.');
    const part = takeOff(bill, item, qty);
    await releaseStock(bill, { actor, cooked: true, reason, items: [part], batch: `off-${new mongoose.Types.ObjectId()}` });
    await refresh(bill, actor);
    await recordAudit(actor, 'table.item_removed', `Took ${qty} ${part.name} off bill #${bill.orderNumber}${part.status === 'pending' ? '' : ' after cooking began'}: ${reason}`, {
      entity: 'order', entityId: bill._id, details: { amount: round(part.price * qty) },
    });
    return { product: part.product };
  });
  announceStock([product]);
  return order;
};

/** The ready dishes are on the table, so the kitchen can forget them. */
const markServed = (orderId) => changeOrder(orderId, (bill) => {
  onTable(bill);
  for (const item of bill.orderItems) if (item.status === 'ready') item.status = 'served';
});

module.exports = {
  addTable, editTable, removeTable, listTables, viewTable, findTable, lockTable, sendToTable, moveBill, joinBills, splitBill, removeItem, markServed,
};
