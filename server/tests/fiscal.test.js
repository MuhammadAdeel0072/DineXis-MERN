// Phase 8B: bills to PRA. A number is only ever PRA's own answer.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, person, outside, work, jobs, connection, enable, usePra, mongoose } = require('./helpers/integrations');

describe('Bills to the tax office', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager;
  before(() => outside.connect());
  after(() => outside.disconnect());
  beforeEach(async () => {
    place = await open(); outside.reset();
    cashier = await person('cashier'); manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 5000 }));
  });
  const sell = async (payment = { method: 'cash', tendered: 5000 }) => (await ok(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', payment }))).order;
  const invoices = () => mongoose.connection.db.collection('fiscalinvoices').find().sort({ _id: 1 }).toArray();
  const list = async (state = '') => (await ok(as(place.admin, 'GET', `/api/integrations/fiscal?state=${state}`))).rows;
  const giveBack = (order, amount) => ok(as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { reason: 'Cold food', method: 'transfer', account: 'EasyPaisa', amount }));
  const decide = (row, body) => as(place.admin, 'POST', `/api/integrations/jobs/${row.job._id}/decide`, body);
  const { fiscalOf } = require('../services/fiscalService');

  test('off: a sale notes nothing for PRA', async () => {
    await sell();
    assert.deepEqual([await invoices(), await jobs()], [[], []]);
  });

  test('a paid bill is sent after the sale, with PRA’s own number for the receipt', async () => {
    await usePra(place);
    const order = await sell();
    assert.deepEqual((({ number, url, isTest }) => ({ number, url, isTest }))(await fiscalOf(order._id)), { number: null, url: null, isTest: true }, 'nothing is claimed before the answer');
    await work();
    const [bill] = outside.bills;
    assert.deepEqual([bill.POSID, bill.TotalBillAmount, bill.PaymentMode, bill.InvoiceType], [900001, order.totalPrice, 1, 1]);
    const [saved] = await invoices();
    assert.deepEqual([saved.state, saved.number, saved.environment, saved.payload.USIN], ['sent', '5000000000001', 'sandbox', bill.USIN]);
    assert.match((await fiscalOf(order._id)).url, /PRAInvNo=5000000000001/);
    const receipt = await as(place.admin, 'GET', `/api/orders/${order._id}/receipt`);
    assert.equal(receipt.status, 200);
    assert.equal(JSON.stringify(await invoices()).includes(outside.KEYS.pra.token), false);
  });

  test('PRA’s refusal is shown as it is and never becomes a number', async () => {
    await usePra(place);
    outside.praAnswer = () => ({ InvoiceNumber: 'Not Available', Code: '102', Response: 'Invalid POSID', Errors: null });
    const order = await sell();
    await work();
    const [row] = await list('attention');
    assert.deepEqual([row.state, row.number, /102.*Invalid POSID/.test(row.problem), row.job.may.retry], ['failed', undefined, true, true]);
    assert.equal((await fiscalOf(order._id)).number, null);
    // An answer that says "received" but has no number is not one either.
    outside.praAnswer = () => ({ InvoiceNumber: '', Code: '100', Response: 'Invoice received successfully' });
    await ok(as(place.admin, 'POST', `/api/integrations/jobs/${row.job._id}/retry`));
    await work();
    assert.equal((await list())[0].state, 'unknown');
  });

  test('no answer: it is not sent again by itself; a person looks it up', async () => {
    await usePra(place);
    let sent = 0;
    outside.trouble = [() => { sent += 1; return 'lost'; }];
    await sell();
    await work();
    await work(72 * 3600000); await work(72 * 3600000);
    let [row] = await list('attention');
    assert.deepEqual([sent, row.state, row.job.may.decide, row.job.may.retry], [1, 'unknown', true, false]);
    assert.equal(await status(as(place.admin, 'POST', `/api/integrations/jobs/${row.job._id}/retry`)), 409);
    assert.equal(await status(decide(row, { arrived: true })), 400, 'the number must be entered');
    assert.equal(await status(decide(row, { arrived: true, number: 'ab' })), 400);
    await ok(decide(row, { arrived: true, number: '5000000000001' }));
    [row] = await list();
    assert.deepEqual([row.state, row.number, Boolean(row.enteredBy)], ['sent', '5000000000001', true]);
    assert.equal(await status(decide(row, { arrived: false })), 409);

    outside.bills = [];
    await sell();
    await work();
    outside.trouble = [];
    [row] = await list('attention');
    await ok(decide(row, { arrived: false }));
    await work();
    assert.deepEqual([(await list())[0].state, outside.bills.length], ['sent', 2]);
  });

  test('a bill that needs a decision is held, and goes out once it is made', async () => {
    const saved = await usePra(place);
    await sell({ method: 'EasyPaisa', reference: 'TRX-1', received: true });
    await work();
    let [row] = await list('attention');
    assert.deepEqual([row.state, /wallet/.test(row.problem), outside.bills.length], ['held', true, 0]);
    await connection(place, { provider: 'pra', environment: 'sandbox', settings: { wallets: '2' } });
    await ok(as(place.admin, 'POST', `/api/integrations/jobs/${row.job._id}/retry`));
    await work();
    [row] = await list();
    assert.deepEqual([row.state, outside.bills[0].PaymentMode, String(row.connection)], ['sent', 2, saved._id]);
  });

  test('money given back is sent as a credit, after the bill itself', async () => {
    await usePra(place, { partRefunds: 'credit' });
    const order = await sell();
    await giveBack(order, 250);
    await work();
    await work(3600000);
    assert.deepEqual(outside.bills.map((b) => [b.InvoiceType, b.TotalBillAmount]), [[1, order.totalPrice], [3, 250]]);
    assert.equal(outside.bills[1].RefUSIN, outside.bills[0].USIN);
    await giveBack(order, 250);
    await work();
    assert.deepEqual(outside.bills.map((b) => b.USIN.slice(8)), ['', '-C1', '-C2']);
  });

  test('a bill from before the connection stays out, also when it is refunded', async () => {
    const order = await sell();
    await usePra(place);
    await giveBack(order, order.totalPrice);
    await work();
    assert.equal(outside.bills.length, 0);
  });

  test('switched off in between, bills wait; an own connection for each branch', async () => {
    const saved = await usePra(place);
    await sell();
    await ok(enable(place, saved._id, false));
    await work();
    assert.deepEqual([(await invoices())[0].state, outside.bills.length], ['waiting', 0]);
    await sell();
    assert.equal((await invoices()).length, 1, 'nothing new while it is off');
  });
});
