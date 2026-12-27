// What is printed for the guest, and pickup orders at the counter.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const PDFDocument = require('pdfkit');
const { generateReceipt } = require('../services/pdfService');
const { real, skipNote, as, open, ok, status, person, cook } = require('./helpers/restaurant');

/** The words on a receipt, and how large its first page is. */
const print = (order, payments = [], settings = {}, options) => {
  const words = [];
  const { text } = PDFDocument.prototype;
  let doc;
  PDFDocument.prototype.text = function (value, ...rest) { doc = this; words.push(String(value)); return text.call(this, value, ...rest); };
  try { generateReceipt(order, new PassThrough(), payments, settings, options); } finally { PDFDocument.prototype.text = text; }
  return { words: words.join('\n'), width: doc.page.width, height: doc.page.height };
};

describe('Receipt', () => {
  const rates = { cash: 16, EasyPaisa: 5, JazzCash: 5, Bank: 5 };
  const bill = (fields = {}) => ({
    orderNumber: 'DX-000007', createdAt: new Date('2026-03-01T20:30:00Z'), source: 'counter', orderType: 'dine-in', tableLabel: 'Garden 1', guests: 3,
    orderItems: [{ name: 'Pizza', variantName: 'Large', qty: 2, price: 1150, notes: 'No onions', selectedOptions: [{ groupName: 'Crust', optionName: 'Stuffed', price: 150 }] }],
    itemsPrice: 2300, taxPrice: 368, shippingPrice: 0, totalPrice: 2668, taxRates: rates, paymentMethod: 'cod', isPaid: true, receiptNumber: 'R-000003', ...fields,
  });
  const shop = { businessName: 'Lahore Grill', businessAddress: '12 Mall Road', businessPhone: '042-111', taxName: 'PST', taxNumber: 'P1234567-8', receiptNote: 'See you again', timezone: 'Asia/Karachi' };
  const has = (words, ...wanted) => { for (const word of wanted) assert.ok(words.includes(word), `"${word}" in:\n${words}`); };

  test('a paid dine-in receipt names the restaurant, the table, the choices and the money', () => {
    const { words } = print(bill(), [{ method: 'cash', amount: 2668, tax: 368, tendered: 3000, change: 332 }], shop);
    has(words, 'Lahore Grill', '12 Mall Road', '042-111', 'P1234567-8', 'R-000003', 'DX-000007', 'Garden 1', 'Guests: 3', '02/03/2026', 'Pizza (Large)', 'Stuffed', 'Rs. 2,300', 'PST', 'Rs. 368', 'Rs. 2,668', 'Rs. 3,000', 'Rs. 332', 'See you again');
  });

  test('a pickup receipt says takeaway and shows no table', () => {
    const { words } = print(bill({ orderType: 'pickup', tableLabel: undefined, guests: undefined }), [], shop);
    has(words, 'Takeaway');
    assert.ok(!/table|guests/i.test(words));
  });

  test('details the owner has not entered are left out, and nothing is made up', () => {
    const { words } = print(bill({ taxPrice: 0, totalPrice: 2300, taxRates: undefined }));
    has(words, 'DineXis');
    assert.ok(!/undefined|null|NaN|tax/i.test(words), words);
  });

  test('an open bill is not called a receipt, and shows what each way to pay comes to', () => {
    const { words } = print(bill({ isPaid: false, receiptNumber: undefined }), [], shop);
    has(words, 'Bill', 'Not paid yet', 'Cash', 'Rs. 2,668', 'EasyPaisa', 'Rs. 2,415');
    assert.ok(!words.includes('Receipt'));
    assert.ok(!print(bill({ isPaid: false, taxRates: { cash: 16, EasyPaisa: 16, JazzCash: 16, Bank: 16 } }), [], shop).words.includes('EasyPaisa'));
  });

  test('a cancelled order can not pass for a receipt', () => {
    has(print(bill({ status: 'CANCELLED', isPaid: false, receiptNumber: undefined }), [], shop).words, 'Cancelled');
  });

  test('a till roll is 80 mm wide and as long as the order needs', () => {
    const short = print(bill(), [], shop, { size: '80mm' });
    const long = print(bill({ orderItems: Array.from({ length: 80 }, (_, i) => ({ name: `Dish ${i}`, qty: 1, price: 10 })) }), [], shop, { size: '80mm' });
    assert.equal(Math.round(short.width), 227);
    assert.ok(long.height > short.height * 3, `${short.height} and ${long.height}`);
    has(long.words, 'Dish 79');
  });
});

describe('At the counter', { skip: real ? false : skipNote }, () => {
  let place; let cashier;
  beforeEach(async () => { place = await open(); cashier = await person('cashier'); });

  test('the owner enters what the receipt says', async () => {
    await ok(as(place.admin, 'PUT', '/api/settings', { businessName: '  Lahore Grill ', taxNumber: 'P1' }));
    const saved = await ok(as(null, 'GET', '/api/settings'));
    assert.deepEqual([saved.businessName, saved.taxNumber, saved.receiptNote], ['Lahore Grill', 'P1', '']);
    assert.equal(await status(as(place.admin, 'PUT', '/api/settings', { businessName: 'x'.repeat(81) })), 400);
    assert.equal(await status(as(cashier, 'PUT', '/api/settings', { businessName: 'Mine' })), 403);
  });

  test('takeaway orders from the app and the counter are found together, and handed over once paid', async () => {
    const online = await place.order({ orderType: 'pickup' });
    await place.order(); // a delivery
    await ok(as(cashier, 'POST', '/api/pos/orders', { orderType: 'dine-in', tableLabel: '4', orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
    const { order } = await ok(as(cashier, 'POST', '/api/pos/orders', { orderType: 'pickup', customerName: 'Hina', phone: '0321-555', orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
    const list = async (query = '') => (await ok(as(cashier, 'GET', `/api/orders?type=pickup&page=1${query}`))).orders.map((o) => o._id).sort();
    assert.deepEqual(await list(), [online._id, order._id].sort());
    assert.deepEqual(await list('&search=hina'), [order._id]);
    await cook(place, order._id);
    const collect = () => as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' });
    assert.deepEqual(await list('&status=ready'), [order._id]);
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    await ok(as(cashier, 'POST', `/api/pos/orders/${order._id}/pay`, { method: 'cash' }));
    await ok(collect());
    assert.deepEqual(await list('&status=DELIVERED'), [order._id]);
  });

  test('the receipt can be asked for on a till roll', async () => {
    const order = await place.order({ orderType: 'pickup' });
    assert.equal(await status(as(cashier, 'GET', `/api/orders/${order._id}/receipt?size=80mm`)), 200);
    assert.equal(await status(as(await person('customer', 'other'), 'GET', `/api/orders/${order._id}/receipt`)), 404);
  });
});
