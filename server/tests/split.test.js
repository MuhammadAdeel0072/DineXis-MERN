// One bill paid in several ways, on a real MongoDB.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, person, tally, mongoose } = require('./helpers/restaurant');

describe('Split payments', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let day; let next = 0;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223', jazzcashNumber: '03001112223', bankAccount: 'PK00TEST' }));
    // Far from the start and the end of a day, wherever the test runs.
    const timezone = ['Asia/Karachi', 'America/New_York', 'Pacific/Auckland'].find((zone) => {
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
      return hour >= 1 && hour < 14;
    });
    await ok(as(place.admin, 'PUT', '/api/settings', { timezone, businessDayStartHour: 0 }));
    day = (await ok(as(null, 'GET', '/api/settings'))).businessDate;
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 1000 }));
  });
  const ref = () => { next += 1; return `SPLIT-${next}`; };
  const cash = (amount, tendered = amount) => ({ method: 'cash', amount, tendered });
  const wallet = (amount, fields = {}) => ({ method: 'EasyPaisa', amount, reference: ref(), received: true, ...fields });
  const waiting = (amount, fields) => wallet(amount, { received: false, ...fields });
  const trySell = (payment, qty = 2, who = cashier) => as(who, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty }], orderType: 'pickup', payment });
  const sell = (parts, qty) => ok(trySell({ parts }, qty));
  const pay = (order, body, who = cashier) => as(who, 'POST', `/api/pos/orders/${order._id}/pay`, body);
  const act = (order, action, body = {}, who = manager) => as(who, 'POST', `/api/payments/orders/${order._id}/${action}`, body);
  const refund = (order, body) => act(order, 'refund', { reason: 'Cold food', ...body });
  const records = (order) => mongoose.model('Payment').find({ order: order._id }).sort({ _id: 1 }).lean();
  const look = async (who = place.admin) => ok(as(who, 'GET', `/api/finance/days/${day}`));
  const account = (view, name) => view.figures.accounts.find((a) => a.account === name);
  const taxed = () => ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 16 }));

  describe('Paying', () => {
    test('each part is recorded with its method, amount and share of the tax; the bill gets one receipt', async () => {
      await taxed();
      const { order, payments, payment } = await sell([cash(460, 500), wallet(700)]); // 1000 + 160 tax
      assert.deepEqual([order.isPaid, order.paymentStatus, order.paymentMethod, order.receiptNumber], [true, 'verified', 'Split', 'R-000001']);
      assert.deepEqual(payments.map((p) => [p.method, p.amount]), [['cash', 460], ['EasyPaisa', 700]]);
      assert.deepEqual([payment.tendered, payment.change], [500, 40], 'the change to give back');
      const saved = await records(order);
      assert.deepEqual(saved.map((p) => p.tax), [63.45, 96.55]);
      assert.ok(saved[0].shift && !saved[1].shift);
      const { figures } = await look();
      assert.deepEqual(figures.sales, { received: 1160, tax: 160, refunds: 0, net: 1000, payments: 2 });
      assert.deepEqual(['cash', 'EasyPaisa'].map((name) => account({ figures }, name).received), [460, 700]);
      const { body } = await as(cashier, 'POST', '/api/shifts/current/close', { countedCash: 1460 });
      assert.equal(body.difference, 0, 'the drawer expects the cash part only');
    });

    test('three uneven parts with paisa still add up to the bill and its tax', async () => {
      await taxed();
      const { order } = await sell([cash(386.67), wallet(386.67), { method: 'Bank', amount: 386.66, reference: ref(), received: true }]);
      const saved = await records(order);
      assert.equal(order.isPaid, true);
      for (const [key, total] of [['amount', 1160], ['tax', 160]]) assert.equal(Math.round(saved.reduce((s, p) => s + p[key], 0) * 100), total * 100, key);
    });

    test('two guests may use the same wallet, with different references', async () => {
      const { order } = await sell([wallet(500), wallet(500)]);
      assert.equal(order.isPaid, true);
      const same = ref();
      assert.equal(await status(trySell({ parts: [wallet(500, { reference: same }), wallet(500, { reference: same })] })), 409);
    });

    test('parts that do not make up the bill are refused, and nothing is saved', async () => {
      const count = () => mongoose.model('Order').countDocuments();
      const wrong = [
        [cash(400), wallet(500)], [cash(600), wallet(500)], [cash(1000), wallet(0)], [cash(1100), wallet(-100)], [cash(500, 400), wallet(500)],
        [cash(500), cash(500)], [cash(1000)], [], [cash(500), wallet(500, { method: 'Card' })], [cash(500), wallet(500, { reference: '' })],
        [cash(500), wallet('all of it')], 'half and half',
      ];
      for (const parts of wrong) assert.equal(await status(trySell({ parts })), 400, JSON.stringify(parts));
      assert.equal(await status(trySell({ parts: [cash(500), wallet(500)] }, 2, manager)), 409, 'cash needs an open drawer');
      assert.deepEqual([await count(), await mongoose.model('Payment').countDocuments()], [0, 0]);
    });

    test('a table that ate first can split the bill, once, however often it is tapped', async () => {
      const { order } = await ok(trySell(undefined));
      const taps = await Promise.all([1, 2, 3, 4].map(() => pay(order, { parts: [cash(300), wallet(700)] })));
      assert.equal(tally(taps)[200], 1, JSON.stringify(tally(taps)));
      assert.deepEqual((await records(order)).map((p) => p.amount), [300, 700]);
    });
  });

  describe('A part that still has to be checked', () => {
    test('the cash counts at once; the bill is paid when the transfer is found', async () => {
      const { order } = await sell([cash(400), waiting(600)]);
      assert.deepEqual([order.isPaid, order.paymentStatus, order.paidAmount, order.receiptNumber], [false, 'pending', 400, undefined]);
      await cook(place, order._id);
      const handOver = () => as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' });
      assert.equal(await status(handOver()), 409);
      const queue = await ok(as(cashier, 'GET', '/api/payments?status=pending'));
      assert.deepEqual(queue.payments.map((p) => [p.method, p.amount, p.status]), [['EasyPaisa', 600, 'pending']]);
      const view = await look();
      assert.equal(view.figures.sales.received, 400);
      const check = view.checks.find((c) => c.key === 'transfers_unchecked');
      assert.deepEqual([check.count, check.amount], [1, 600]);
      const paid = await ok(act(order, 'verify', { paymentId: queue.payments[0]._id }, cashier));
      assert.deepEqual([paid.isPaid, paid.paymentStatus, paid.receiptNumber], [true, 'verified', 'R-000001']);
      assert.equal(await status(act(order, 'verify')), 409);
      await ok(handOver());
    });

    test('with two transfers waiting, staff say which one they mean', async () => {
      const { order } = await sell([waiting(300), waiting(700)]);
      assert.equal(await status(act(order, 'verify')), 400);
      const { payments } = await ok(as(cashier, 'GET', '/api/payments?status=pending'));
      assert.deepEqual(payments.map((p) => p.amount), [300, 700]);
      const other = await sell([waiting(400), waiting(600)]);
      assert.equal(await status(act(other.order, 'verify', { paymentId: payments[0]._id })), 404, 'a payment of another order');
      await ok(act(order, 'verify', { paymentId: payments[1]._id }));
      assert.deepEqual([(await load(order._id)).isPaid, (await load(order._id)).paidAmount], [false, 700]);
      await ok(act(order, 'verify', { paymentId: payments[0]._id }));
      assert.equal((await load(order._id)).isPaid, true);
    });

    test('a transfer that was not found leaves its amount to pay, in any way', async () => {
      await taxed();
      const { order } = await sell([cash(460), waiting(700)]);
      await ok(act(order, 'reject', { reason: 'Nothing arrived' }));
      const open1 = await load(order._id);
      assert.deepEqual([open1.isPaid, open1.paymentStatus, open1.paidAmount, open1.paymentNote], [false, 'partly_paid', 460, 'Nothing arrived']);
      assert.equal(await status(pay(order, { parts: [cash(500), wallet(660)] })), 400, 'only Rs 700 is left');
      await ok(pay(order, { method: 'cash', tendered: 1000 }));
      const live = (await records(order)).filter((p) => p.live);
      assert.deepEqual(live.map((p) => [p.method, p.amount, p.change]), [['cash', 460, 0], ['cash', 700, 300]]);
      assert.equal(live.reduce((s, p) => s + Math.round(p.tax * 100), 0), 16000);
      assert.equal((await load(order._id)).isPaid, true);
    });

    test('when no part was found the bill is simply unpaid again', async () => {
      const { order } = await sell([waiting(300), waiting(700)]);
      for (const p of await records(order)) await ok(act(order, 'reject', { reason: 'Nothing arrived', paymentId: p._id }));
      const after = await load(order._id);
      assert.deepEqual([after.isPaid, after.paymentStatus, after.paidAmount, after.paymentMethod], [false, 'unpaid', 0, 'cod']);
      await ok(pay(order, { parts: [cash(500), wallet(500)] }));
    });

    test('the guest can pay the missing part in cash instead', async () => {
      const { order } = await sell([cash(400), waiting(600)]);
      await ok(act(order, 'switch-to-cash', {}, cashier));
      assert.deepEqual([(await load(order._id)).paymentStatus, (await load(order._id)).paidAmount], ['partly_paid', 400]);
      await ok(pay(order, { method: 'cash', tendered: 600 }));
      assert.equal((await load(order._id)).isPaid, true);
    });
  });

  describe('Refunds', () => {
    test('a part of one payment goes back the way it came', async () => {
      await taxed();
      const { order } = await sell([cash(460), wallet(700)]);
      const [, transfer] = await records(order);
      const listed = await ok(as(cashier, 'GET', `/api/payments/orders/${order._id}`));
      assert.deepEqual(listed.payments.map((p) => [p.method, p.amount]), [['cash', 460], ['EasyPaisa', 700]]);
      assert.equal(await status(as(place.customer, 'GET', `/api/payments/orders/${order._id}`)), 403);
      assert.equal(await status(refund(order, { amount: 100, method: 'transfer' })), 400, 'which payment?');
      const after = await ok(refund(order, { amount: 100, method: 'transfer', paymentId: transfer._id }));
      assert.deepEqual([after.refundedAmount, after.paymentStatus], [100, 'partly_refunded']);
      assert.equal(await status(refund(order, { amount: 600.01, method: 'transfer', paymentId: transfer._id })), 409);
      const view = await look();
      assert.deepEqual([account(view, 'EasyPaisa').refunds, account(view, 'cash').refunds], [100, 0]);
      assert.equal(view.figures.sales.refunds, 100);
    });

    test('everything goes back in one step: cash from a drawer, the rest by transfer', async () => {
      await taxed();
      const { order } = await sell([cash(460), wallet(700)]);
      const [till, transfer] = await records(order);
      const { shift } = await ok(as(cashier, 'GET', '/api/shifts/current'));
      const body = { requestId: 'one-tap', parts: [
        { paymentId: till._id, amount: 460, method: 'cash', shiftId: shift._id }, { paymentId: transfer._id, amount: 700, method: 'transfer' },
      ] };
      // One wrong part, and none of it happens.
      assert.equal(await status(refund(order, { ...body, requestId: 'x', parts: [body.parts[0], { ...body.parts[1], amount: 701 }] })), 409);
      assert.equal((await load(order._id)).refundedAmount, 0);
      await ok(refund(order, body));
      const again = await ok(refund(order, body)); // the same tap
      assert.deepEqual([again.refundedAmount, again.paymentStatus], [1160, 'refunded']);
      const { figures } = await look();
      assert.deepEqual(figures.sales, { received: 1160, tax: 0, refunds: 1160, net: 0, payments: 2 });
      assert.deepEqual(['cash', 'EasyPaisa'].map((n) => account({ figures }, n).net), [0, 0]);
      const { body: shut } = await as(cashier, 'POST', '/api/shifts/current/close', { countedCash: 1000 });
      assert.equal(shut.difference, 0);
      assert.equal(await status(refund(order, { amount: 1, method: 'transfer', paymentId: transfer._id })), 409);
      for (const parts of [[], 'all', [{}], [{ paymentId: 'x', amount: 1, method: 'cash' }]]) assert.equal(await status(refund(order, { parts })), 400, JSON.stringify(parts));
    });

    test('a cancelled bill that was partly paid owes back only what came in', async () => {
      const { order } = await sell([cash(400), waiting(600)]);
      const [till, transfer] = await records(order);
      const { shift } = await ok(as(cashier, 'GET', '/api/shifts/current'));
      const giveBack = () => refund(order, { amount: 400, method: 'cash', paymentId: till._id, shiftId: shift._id });
      assert.equal(await status(giveBack()), 409, 'not while the order goes on');
      await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest left' }));
      const due = async () => (await ok(as(manager, 'GET', '/api/payments?status=refund_due'))).payments.map((p) => [p.method, p.amount - p.refundedAmount]);
      const check = async () => (await look()).checks.find((c) => c.key === 'refunds_due');
      assert.deepEqual([await due(), (await check()).amount], [[['cash', 400]], 400]);
      await ok(giveBack());
      assert.deepEqual([await due(), await check(), (await load(order._id)).paymentStatus], [[], undefined, 'pending']);
      // The transfer turns up after all, so it is owed back too.
      await ok(act(order, 'verify', { paymentId: transfer._id }));
      assert.deepEqual([await due(), (await check()).amount], [[['EasyPaisa', 600]], 600]);
      await ok(refund(order, { amount: 600, method: 'transfer' }));
      assert.deepEqual([await due(), (await load(order._id)).paymentStatus], [[], 'refunded']);
    });
  });

  test('dishes on a split bill are sold once, with one cost', async () => {
    const cost = () => ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${place.dish._id}`, { cost: 300 }));
    const dishes = async () => (await ok(as(place.admin, 'GET', '/api/finance/profit'))).dishes;
    await cost();
    const { order } = await sell([cash(333.33), wallet(666.67)]);
    const [row] = (await dishes()).rows;
    assert.deepEqual([row.qty, row.sales, row.cost, row.margin], [2, 1000, 600, 400]);
    // Cancelled before cooking and given back: no sale and no cost.
    await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest left' }));
    const [till, transfer] = await records(order);
    const { shift } = await ok(as(cashier, 'GET', '/api/shifts/current'));
    await ok(refund(order, { parts: [{ paymentId: till._id, amount: 333.33, method: 'cash', shiftId: shift._id }, { paymentId: transfer._id, amount: 666.67, method: 'transfer' }] }));
    const after = await dishes();
    assert.deepEqual([after.rows[0].qty, after.costedSales, after.cost], [0, 0, 0]);
  });

  test('a dish on a partly paid bill counts for the part that was paid', async () => {
    await ok(as(place.admin, 'PUT', `/api/finance/dish-costs/${place.dish._id}`, { cost: 300 }));
    const { order } = await sell([cash(500), waiting(500)]);
    const dish = async () => { const [row] = (await ok(as(place.admin, 'GET', '/api/finance/profit'))).dishes.rows; return [row.qty, row.sales, row.cost]; };
    assert.deepEqual(await dish(), [1, 500, 300]);
    await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guest left' }));
    assert.deepEqual(await dish(), [0, 500, 0], 'nothing was cooked; the money is still to be given back');
  });

  test('the receipt lists every part', async () => {
    const PDFDocument = require('pdfkit');
    const { generateReceipt } = require('../services/pdfService');
    const { order } = await sell([cash(400), wallet(600)]);
    const words = []; const { text } = PDFDocument.prototype;
    PDFDocument.prototype.text = function (value, ...rest) { words.push(String(value)); return text.call(this, value, ...rest); };
    try {
      generateReceipt(await load(order._id), new (require('node:stream').PassThrough)(), await records(order));
    } finally { PDFDocument.prototype.text = text; }
    for (const word of ['Cash', 'Rs. 400', 'EasyPaisa', 'Rs. 600']) assert.ok(words.includes(word), `${word} in ${words}`);
    assert.equal(await status(as(cashier, 'GET', `/api/orders/${order._id}/receipt`)), 200);
  });

  test('a database from before split payments accepts them after connecting', async () => {
    const payments = mongoose.connection.collection('payments');
    await payments.createIndex({ order: 1 }, { unique: true, partialFilterExpression: { live: true } });
    const { allowSplitPayments } = require('../config/db');
    await allowSplitPayments(mongoose.connection);
    await allowSplitPayments(mongoose.connection); // nothing left to do
    assert.equal((await sell([cash(400), wallet(600)])).order.isPaid, true);
  });
});
