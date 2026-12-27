// Slice D on a real MongoDB: money recorded once, by the right person.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, deliver, tally, person, request, mongoose } = require('./helpers/restaurant');

describe('Payments', { skip: real ? false : skipNote }, () => {
  let place;
  beforeEach(async () => {
    place = await open();
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
  });
  const transfer = (reference = 'TRX 123-456', extra = {}) => place.order({ paymentMethod: 'EasyPaisa', paymentReference: reference, ...extra });
  const act = (order, action, body, by = place.admin) => as(by, 'POST', `/api/payments/orders/${order._id}/${action}`, body);
  const today = async (type = 'sales') => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    return ok(as(place.admin, 'GET', `/api/reports/${type}?startDate=${day}&endDate=${day}`));
  };

  describe('Accounts customers pay into', () => {
    test('made-up default numbers are never shown, and a method without an account is refused', async () => {
      await mongoose.connection.collection('paymentconfigs').updateMany({}, { $set: { jazzcashNumber: '03007654321', bankAccount: '1234567890123456', bankName: 'Habib Bank Limited (HBL)', accountTitle: 'DINEXIS' } });
      const { body } = await request('GET', '/api/payments/config');
      assert.deepEqual([body.easypaisaNumber, body.jazzcashNumber, body.bankAccount, body.bankName], ['03451112223', '', '', '']);
      assert.equal(await status(place.tryOrder({ paymentMethod: 'JazzCash', paymentReference: 'ABC123' })), 400);
      assert.equal(await status(place.tryOrder({ paymentMethod: 'Bitcoin' })), 400);
    });

    test('an account can be removed again, and only an admin may change them', async () => {
      assert.equal(await status(as(place.customer, 'PUT', '/api/payments/config', { easypaisaNumber: '03009998887' })), 401);
      await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '' }));
      assert.equal((await request('GET', '/api/payments/config')).body.easypaisaNumber, '');
    });
  });

  describe('Checking transfers', () => {
    test('a claimed transfer waits, unpaid, until staff verify it', async () => {
      const order = await transfer('TRX 1', { isPaid: true });
      assert.deepEqual([order.isPaid, order.paymentStatus], [false, 'pending']);
      const queue = await ok(as(place.admin, 'GET', '/api/payments?status=pending'));
      assert.deepEqual(queue.payments.map((p) => [p.order._id, p.reference, p.amount]), [[order._id, 'TRX 1', 500]]);
      assert.equal(await status(act(order, 'verify', {}, place.customer)), 403);
      assert.equal(await status(act(order, 'verify', {}, place.chef)), 403);
      await ok(act(order, 'verify'));
      const paid = await load(order._id);
      assert.deepEqual([paid.isPaid, paid.paymentStatus], [true, 'verified']);
      assert.equal((await ok(as(place.admin, 'GET', '/api/payments?status=pending'))).total, 0);
    });

    test('five people verifying at once record one payment', async () => {
      const order = await transfer();
      const all = await Promise.all(Array.from({ length: 5 }, () => act(order, 'verify')));
      assert.deepEqual(tally(all), { 200: 1, 409: 4 });
      assert.equal(await mongoose.connection.collection('payments').countDocuments({}), 1);
      assert.equal((await today()).totalSales, 500);
    });

    test('the same reference cannot pay for two orders, however it is typed', async () => {
      await transfer('TRX 123-456');
      const again = await place.tryOrder({ paymentMethod: 'EasyPaisa', paymentReference: 'trx123456' });
      assert.equal(again.status, 409);
      assert.match(again.body.message, /reference/i);
      const both = await Promise.all([1, 2, 3].map(() => place.tryOrder({ paymentMethod: 'EasyPaisa', paymentReference: 'SAME-REF' })));
      assert.deepEqual(tally(both), { 201: 1, 409: 2 });
    });

    test('a rejected transfer needs a reason, and the customer can send the right reference', async () => {
      const order = await transfer('WRONG1');
      assert.equal(await status(act(order, 'reject', {})), 400);
      await ok(act(order, 'reject', { reason: 'No such transfer' }));
      const seen = await ok(as(place.customer, 'GET', `/api/orders/${order._id}`));
      assert.deepEqual([seen.paymentStatus, seen.paymentNote], ['rejected', 'No such transfer']);
      const send = (reference, by = place.customer) => as(by, 'PUT', `/api/payments/orders/${order._id}/reference`, { reference });
      assert.equal(await status(send('RIGHT1', await person('customer', 'other'))), 404);
      await ok(send('RIGHT1'));
      await ok(act(order, 'verify'));
      assert.equal((await load(order._id)).paymentReference, 'RIGHT1');
      assert.equal(await status(send('LATER')), 409);
      await transfer('WRONG1'); // the rejected reference is free again
    });

    test('an unpaid order can be changed to cash', async () => {
      const order = await transfer();
      await ok(act(order, 'switch-to-cash'));
      assert.equal((await load(order._id)).paymentMethod, 'cod');
      await cook(place, order._id);
      await deliver(place, order._id);
      assert.equal((await load(order._id)).isPaid, true);
    });

    test('staff cannot verify the payment of their own order', async () => {
      const order = await place.order({ paymentMethod: 'EasyPaisa', paymentReference: 'MINE1' }, place.admin);
      assert.equal(await status(act(order, 'verify')), 403);
    });

    test('a transfer order from before this update can be verified', async () => {
      const { insertedId } = await mongoose.connection.collection('orders').insertOne({
        user: new mongoose.Types.ObjectId(place.customer.id), orderNumber: 'DX-800001', status: 'PENDING', orderType: 'dine-in', totalPrice: 700,
        paymentMethod: 'Bank', paymentReference: 'OLD9', isPaid: false, statusHistory: [], createdAt: new Date(),
        shippingAddress: { phoneNumber: '1', address: 'x' }, orderItems: [],
      });
      assert.equal((await ok(as(place.admin, 'GET', '/api/payments?status=pending'))).total, 1);
      await ok(act({ _id: insertedId }, 'verify'));
      assert.equal((await today()).totalSales, 700);
    });
  });

  describe('Handing over', () => {
    test('a rider cannot leave with an unverified transfer order', async () => {
      const { _id } = await transfer();
      await cook(place, _id);
      for (const step of ['claim', 'accept']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${_id}`));
      const refused = await as(place.rider, 'POST', `/api/rider/pickup/${_id}`);
      assert.equal(refused.status, 409);
      assert.match(refused.body.message, /payment/i);
      await ok(act({ _id }, 'verify'));
      await ok(as(place.rider, 'POST', `/api/rider/pickup/${_id}`));
    });

    test('cash is recorded once, with the rider who took it', async () => {
      const { _id } = await place.order();
      await cook(place, _id);
      for (const step of ['claim', 'accept', 'pickup', 'arrived']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${_id}`));
      assert.equal(await status(as(place.rider, 'POST', `/api/rider/delivered/${_id}`, {})), 400);
      const collect = () => as(place.rider, 'POST', `/api/rider/collect-cash/${_id}`);
      await Promise.all([collect(), collect(), collect()]);
      await ok(as(place.rider, 'POST', `/api/rider/delivered/${_id}`, {}));
      const payments = await mongoose.connection.collection('payments').find({}).toArray();
      assert.deepEqual(payments.map((p) => [p.method, p.amount, p.status, String(p.collectedBy)]), [['cash', 500, 'verified', place.rider.id]]);
    });

    test('a rider cannot record cash for a transfer order', async () => {
      const { _id } = await transfer();
      await ok(act({ _id }, 'verify'));
      await cook(place, _id);
      for (const step of ['claim', 'accept', 'pickup']) await ok(as(place.rider, 'POST', `/api/rider/${step}/${_id}`));
      assert.equal(await status(as(place.rider, 'POST', `/api/rider/collect-cash/${_id}`)), 409);
    });
  });

  describe('Refunds', () => {
    test('refunds never exceed what was paid, even when made together', async () => {
      const order = await transfer();
      const refund = (amount, reason = 'Cold food') => act(order, 'refund', { amount, reason, method: 'transfer' });
      assert.equal(await status(refund(100)), 409, 'nothing was paid yet');
      await ok(act(order, 'verify'));
      assert.equal(await status(refund(0)), 400);
      assert.equal(await status(refund(100, '')), 400);
      assert.equal(await status(refund(501)), 409);
      const all = await Promise.all([1, 2, 3, 4].map(() => refund(200)));
      assert.deepEqual(tally(all), { 200: 2, 409: 2 });
      assert.deepEqual([(await load(order._id)).refundedAmount, (await today()).totalSales], [400, 100]);
      await ok(refund(100));
      const after = await load(order._id);
      assert.deepEqual([after.paymentStatus, after.isPaid], ['refunded', true]);
      assert.equal(await status(act(order, 'verify')), 409);
    });

    test('a paid order that was cancelled is listed until the money is returned', async () => {
      const order = await transfer();
      await ok(act(order, 'verify'));
      await ok(as(place.admin, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Closed early' }));
      const due = () => ok(as(place.admin, 'GET', '/api/payments?status=refund_due'));
      assert.equal((await due()).total, 1);
      await ok(act(order, 'refund', { amount: 500, reason: 'Order cancelled', method: 'transfer' }));
      assert.equal((await due()).total, 0);
    });
  });

  describe('Reports', () => {
    test('sales are money received, by day of payment, without counting anything twice', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10 }));
      const orders = mongoose.connection.collection('orders');
      const base = { statusHistory: [], shippingAddress: {}, orderItems: [], user: new mongoose.Types.ObjectId(place.customer.id) };
      await orders.insertMany([
        { ...base, orderNumber: 'OLD-1', status: 'DELIVERED', isPaid: true, paidAt: new Date(), createdAt: new Date('2020-01-01'), totalPrice: 300, taxPrice: 0, paymentMethod: 'cod' },
        { ...base, orderNumber: 'OLD-2', status: 'DELIVERED', isPaid: true, paidAt: new Date('2020-01-01'), createdAt: new Date('2020-01-01'), totalPrice: 999, taxPrice: 0, paymentMethod: 'cod' },
        { ...base, orderNumber: 'PLAN', status: 'DELIVERED', isPaid: true, isSubscriptionOrder: true, createdAt: new Date(), totalPrice: 5000, taxPrice: 0, paymentMethod: 'Wallet' },
      ]);
      const order = await transfer(); // 500 + 50 tax
      await transfer('UNPAID1');
      await ok(act(order, 'verify'));
      const sales = await today();
      assert.deepEqual([sales.totalSales, sales.tax, sales.refunds], [800, 50, 0]);
      assert.deepEqual([sales.paymentBreakdown.Cash.total, sales.paymentBreakdown.Online.total], [300, 500]);
      const all = await ok(as(place.admin, 'GET', '/api/analytics/dashboard'));
      assert.equal(all.totalSales, 1799);
      const finance = await today('finance');
      assert.deepEqual([finance.totalIncome, finance.netProfit], [800, 800]);
      assert.match(finance.note, /not profit/i);
      assert.equal((await today('daily-closing')).totalSales, 800);
      for (const type of ['staff', 'inventory']) await today(type);
    });
  });

  test('money actions leave audit entries that cannot be changed', async () => {
    const order = await transfer();
    await ok(act(order, 'verify'));
    await ok(act(order, 'refund', { amount: 50, reason: 'Late', method: 'transfer' }));
    const AuditLog = require('../models/AuditLog');
    const entries = await AuditLog.find({ entity: 'order' }).sort({ createdAt: 1 }).lean();
    assert.deepEqual(entries.map((e) => [e.action, String(e.actor)]), [['payment.verified', place.admin.id], ['payment.refunded', place.admin.id]]);
    await assert.rejects(AuditLog.updateOne({}, { $set: { summary: 'x' } }));
    await assert.rejects(AuditLog.deleteMany({}));
  });
});
