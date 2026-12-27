const asyncHandler = require('express-async-handler');
const tables = require('../services/tableService');
const { validateItems } = require('./orderController');
const { announceNewOrder, announceUpdate, cleanText } = require('../services/orderService');
const { emitEvent } = require('../services/socketService');
const { httpError } = require('../services/httpError');

const announceTables = () => emitEvent(null, 'adminAction', { type: 'tablesUpdate' });

const readGuests = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (!Number.isInteger(value) || value < 1 || value > 100) throw httpError(400, 'Enter how many guests there are');
  return value;
};

// @desc    All tables with their open bills
// @route   GET /api/tables
const listTables = asyncHandler(async (req, res) => { res.json({ tables: await tables.listTables() }); });

// @route   GET /api/tables/:id
const getTable = asyncHandler(async (req, res) => { res.json(await tables.viewTable(req.params.id)); });

// @route   POST /api/tables {number, seats, area}
const createTable = asyncHandler(async (req, res) => {
  const table = await tables.addTable(req.body, req.user);
  announceTables();
  res.status(201).json(table);
});

// @route   PUT /api/tables/:id {number, seats, area, inUse}
const updateTable = asyncHandler(async (req, res) => {
  const table = await tables.editTable(req.params.id, req.body, req.user);
  announceTables();
  res.json(table);
});

// @route   DELETE /api/tables/:id
const deleteTable = asyncHandler(async (req, res) => {
  await tables.removeTable(req.params.id, req.user);
  announceTables();
  res.json({ message: 'Table removed' });
});

// @desc    Send dishes to the kitchen for a table, on its open bill or a new one
// @route   POST /api/tables/:id/orders {orderItems, orderId, guests, customerName, note, requestId}
const orderForTable = asyncHandler(async (req, res) => {
  validateItems(req.body.orderItems);
  const { orderItems, orderId, requestId } = req.body;
  const { order, created, repeated } = await tables.sendToTable(req.params.id, {
    orderItems, orderId, requestId, guests: readGuests(req.body.guests), customerName: cleanText(req.body.customerName, 100), phone: cleanText(req.body.phone, 30), note: cleanText(req.body.note, 500),
  }, req.user);
  if (!repeated) (created ? announceNewOrder : announceUpdate)(order);
  res.status(created ? 201 : 200).json({ order, created });
});

// @route   POST /api/tables/bills/:orderId/move {tableId}
const moveBill = asyncHandler(async (req, res) => {
  const { order } = await tables.moveBill(req.params.orderId, req.body.tableId, req.user);
  announceUpdate(order);
  res.json(order);
});

// @desc    Put this bill's dishes on another bill
// @route   POST /api/tables/bills/:orderId/join {orderId}
const joinBill = asyncHandler(async (req, res) => {
  const { order, source } = await tables.joinBills(req.params.orderId, req.body.orderId, req.user);
  announceUpdate(source);
  announceUpdate(order);
  res.json(order);
});

// @desc    Move chosen dishes to a new bill
// @route   POST /api/tables/bills/:orderId/split {items: [{itemId, qty}]}
const splitBill = asyncHandler(async (req, res) => {
  const { order, from } = await tables.splitBill(req.params.orderId, req.body.items, req.user);
  announceUpdate(from);
  announceUpdate(order);
  res.status(201).json({ order, from });
});

// @desc    Take a dish off after it was sent
// @route   POST /api/tables/bills/:orderId/remove {itemId, qty, reason}
const removeItem = asyncHandler(async (req, res) => {
  const { itemId, qty } = req.body;
  const order = await tables.removeItem(req.params.orderId, { itemId, qty, reason: cleanText(req.body.reason, 300) }, req.user);
  announceUpdate(order);
  res.json(order);
});

// @route   POST /api/tables/bills/:orderId/served
const markServed = asyncHandler(async (req, res) => {
  const { order } = await tables.markServed(req.params.orderId);
  announceUpdate(order);
  res.json(order);
});

module.exports = { listTables, getTable, createTable, updateTable, deleteTable, orderForTable, moveBill, joinBill, splitBill, removeItem, markServed };
