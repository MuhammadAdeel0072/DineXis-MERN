const asyncHandler = require('express-async-handler');
const Payment = require('../models/Payment');
const { createOrder, changeOrder, announceNewOrder, announceUpdate, cleanText } = require('../services/orderService');
const { validateItems } = require('./orderController');
const { priceOrderItems, computeOrderTotals } = require('../services/pricingService');
const { getSettings } = require('../services/settingsService');
const { readPaymentMethod, isCash } = require('../services/paymentRules');
const { assertMethodAvailable } = require('../services/paymentConfigService');
const { openTransfer, verifyTransfer, switchToCash, recordCash } = require('../services/paymentRecordService');
const { useOwnShift } = require('../services/shiftService');
const { isDelivery } = require('../services/orderRules');
const { httpError } = require('../services/httpError');
const { readAmount } = require('../services/money');

// @desc    What these dishes cost now, with deals and tax. Saves nothing.
// @route   POST /api/pos/quote
const quote = asyncHandler(async (req, res) => {
  validateItems(req.body.orderItems);
  const { items, itemsPrice } = await priceOrderItems(req.body.orderItems);
  res.json({ items, ...computeOrderTotals(itemsPrice, await getSettings(), false) });
});

/**
 * How the guest pays. For a transfer, `received` means the cashier has seen it
 * arrive; without it the payment waits in the queue like any other.
 */
const readPayment = async (payment) => {
  if (!payment || typeof payment !== 'object') throw httpError(400, 'Choose how the guest pays');
  if (typeof payment.method !== 'string' || !payment.method) throw httpError(400, 'Choose how the guest pays');
  const method = readPaymentMethod(payment.method);
  if (method === 'cod') {
    const tendered = payment.tendered === undefined ? undefined : readAmount(payment.tendered, 'Enter the cash the guest gave');
    return { method, tendered };
  }
  await assertMethodAvailable(method);
  const reference = cleanText(payment.reference, 200);
  if (reference.length < 4) throw httpError(400, 'Enter the payment reference');
  return { method, reference, received: payment.received === true };
};

const takePayment = async (order, { method, tendered, reference, received }, actor) => {
  if (order.isPaid) throw httpError(409, 'This order is already paid');
  if (method === 'cod') {
    if (!isCash(order)) await switchToCash(order, { actor });
    const shift = await useOwnShift(actor);
    await recordCash(order, { actor, shift: shift._id, tendered });
    return;
  }
  // A new reference replaces an earlier one that nobody has confirmed.
  if (!isCash(order) && order.paymentStatus === 'pending') await switchToCash(order, { actor });
  order.paymentMethod = method;
  await openTransfer(order, reference);
  if (received) await verifyTransfer(order, { actor });
};

const paymentOf = (order) => Payment.findOne({ order: order._id, live: true }).select('method status amount tendered change reference').lean();

// @desc    Take an order at the counter, paid now or later
// @route   POST /api/pos/orders
const createCounterOrder = asyncHandler(async (req, res) => {
  const { orderItems, orderType, requestId } = req.body;
  validateItems(orderItems);
  if (!['dine-in', 'pickup'].includes(orderType)) throw httpError(400, 'Choose dine-in or takeaway');
  const tableLabel = cleanText(req.body.tableLabel, 30);
  if (orderType === 'dine-in' && !tableLabel) throw httpError(400, 'Enter the table');
  const payment = req.body.payment ? await readPayment(req.body.payment) : null;
  const { items, itemsPrice } = await priceOrderItems(orderItems);

  const { order, created } = await createOrder({
    source: 'counter',
    orderType,
    tableLabel: orderType === 'dine-in' ? tableLabel : undefined,
    orderItems: items,
    shippingAddress: { fullName: cleanText(req.body.customerName, 100) || undefined, phoneNumber: cleanText(req.body.phone, 30) || undefined },
    specialInstructions: cleanText(req.body.specialInstructions, 500),
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    ...computeOrderTotals(itemsPrice, await getSettings(), false),
    isPaid: false,
    status: 'RECEIVED', // the cashier has already accepted it
  }, {
    actor: req.user,
    requestId,
    within: payment ? (draft) => takePayment(draft, payment, req.user) : undefined,
  });
  if (created) announceNewOrder(order);
  res.status(created ? 201 : 200).json({ order, payment: await paymentOf(order) });
});

// @desc    Pay for an order the guest is collecting or eating here
// @route   POST /api/pos/orders/:id/pay
const payCounterOrder = asyncHandler(async (req, res) => {
  const payment = await readPayment(req.body);
  const { order } = await changeOrder(req.params.id, async (loaded) => {
    if (isDelivery(loaded)) throw httpError(409, 'The rider collects the payment for a delivery');
    if (loaded.status === 'CANCELLED') throw httpError(409, 'This order was cancelled');
    await takePayment(loaded, payment, req.user);
  });
  announceUpdate(order);
  res.json({ order, payment: await paymentOf(order) });
});

module.exports = { quote, createCounterOrder, payCounterOrder };
