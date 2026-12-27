// Slice F on a real MongoDB: counter sales, receipts and cash shifts.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, tally, person, mongoose } = require('./helpers/restaurant');

describe('Counter', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
  });
  const openShift = (who = cashier, openingFloat = 1000) => as(who, 'POST', '/api/shifts', { openingFloat });
  const sell = (fields = {}, who = cashier) => as(who, 'POST', '/api/pos/orders', {
    orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', ...fields,
  });
  const cashSale = (fields) => sell({ payment: { method: 'cash', tendered: 1500 }, ...fields });
  const close = (countedCash, who = cashier) => as(who, 'POST', '/api/shifts/current/close', { countedCash });
  const pay = (id, body, who = cashier) => as(who, 'POST', `/api/pos/orders/${id}/pay`, body);

  describe('Selling', () => {
    test('a paid cash sale goes to the kitchen with a receipt number and change', async () => {
      await ok(openShift());
      const { order, payment } = await ok(cashSale({ orderType: 'dine-in', tableLabel: 'T4', customerName: 'Bilal', specialInstructions: 'No chilli' }));
      assert.deepEqual([order.source, order.orderType, order.tableLabel, order.status, order.isPaid, order.totalPrice], ['counter', 'dine-in', 'T4', 'RECEIVED', true, 1000]);
      assert.deepEqual([payment.tendered, payment.change, order.receiptNumber], [1500, 500, 'R-000001']);
      const [ticket] = await ok(as(place.chef, 'GET', '/api/chef/orders'));
      assert.deepEqual([ticket.tableLabel, ticket.specialInstructions, ticket.shippingAddress.fullName], ['T4', 'No chilli', 'Bilal']);
      await cook(place, order._id);
      await ok(as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' }));
      assert.equal((await load(order._id)).status, 'DELIVERED');
    });

    test('prices come from the menu, tax from the settings, and there is no delivery fee', async () => {
      await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10, deliveryFee: 100, freeDeliveryAbove: 0 }));
      await ok(openShift());
      const { order } = await ok(sell({ orderItems: [{ product: String(place.dish._id), qty: 1, price: 1 }], totalPrice: 1 }));
      assert.deepEqual([order.itemsPrice, order.taxPrice, order.shippingPrice, order.totalPrice, order.isPaid], [500, 50, 0, 550, false]);
    });

    test('a quote shows the price the server will charge, and saves nothing', async () => {
      await place.product({ name: 'Naan', price: 50 });
      await ok(as(place.admin, 'PUT', '/api/settings', { taxRatePercent: 10 }));
      const quote = await ok(as(cashier, 'POST', '/api/pos/quote', { orderItems: [{ product: String(place.dish._id), qty: 2, price: 1 }] }));
      assert.deepEqual([quote.items[0].price, quote.itemsPrice, quote.taxPrice, quote.totalPrice], [500, 1000, 100, 1100]);
      assert.equal(await mongoose.connection.collection('orders').countDocuments({}), 0);
    });

    test('the counter list shows what is still to be collected or paid', async () => {
      const { order } = await ok(sell());
      await place.order();
      const pickup = await place.order({ orderType: 'pickup' });
      const list = await ok(as(cashier, 'GET', '/api/orders?page=1&type=collect&status=new'));
      assert.deepEqual(list.orders.map((o) => o._id), [pickup._id, order._id]);
    });

    test('only counter staff may sell, and cash needs an open shift', async () => {
      for (const who of [place.customer, place.chef, place.rider]) assert.equal(await status(sell({}, who)), 403);
      assert.equal(await status(cashSale()), 409);
      assert.equal(await mongoose.connection.collection('orders').countDocuments({}), 0, 'nothing is half saved');
      await ok(sell()); // pay later needs no drawer
    });

    test('bad input is refused', async () => {
      await ok(openShift());
      for (const fields of [{ orderItems: [] }, { orderType: 'delivery' }, { orderType: 'dine-in' }, { payment: { method: 'cash', tendered: 999 } },
        { payment: { method: 'cash', tendered: 'lots' } }, { payment: { method: 'Bitcoin' } }, { payment: { method: 'JazzCash', reference: 'ABCD' } }, { payment: { method: 'EasyPaisa' } }]) {
        assert.equal(await status(sell(fields)), 400, JSON.stringify(fields));
      }
    });

    test('a double tap makes one sale', async () => {
      await ok(openShift());
      const all = await Promise.all([1, 2, 3, 4].map(() => cashSale({ requestId: 'tap-1' })));
      assert.deepEqual(tally(all), { 200: 3, 201: 1 });
      assert.equal(await mongoose.connection.collection('payments').countDocuments({}), 1);
    });

    test('receipt numbers have no gaps or repeats when several tills sell at once', async () => {
      const tills = [cashier, manager, place.admin];
      await Promise.all(tills.map((who) => ok(openShift(who))));
      const sales = await Promise.all(Array.from({ length: 12 }, (_, i) => ok(sell({ payment: { method: 'cash' } }, tills[i % 3]))));
      assert.deepEqual(sales.map((s) => s.order.receiptNumber).sort(), Array.from({ length: 12 }, (_, i) => `R-${String(i + 1).padStart(6, '0')}`));
    });

    test('counted stock limits counter sales too', async () => {
      await ok(as(place.admin, 'PUT', `/api/inventory/${place.dish._id}/tracking`, { trackStock: true, count: 3 }));
      await ok(sell());
      assert.equal(await status(sell()), 409);
    });
  });

  describe('Paying later', () => {
    test('an order is paid once, and cannot be handed over unpaid', async () => {
      await ok(openShift());
      const { order } = await ok(sell({ orderType: 'dine-in', tableLabel: '7' }));
      await cook(place, order._id);
      const all = await Promise.all([1, 2, 3].map(() => pay(order._id, { method: 'cash', tendered: 1000 })));
      assert.deepEqual(tally(all), { 200: 1, 409: 2 });
      await ok(as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' }));
    });

    test('a transfer counts only when the cashier says it arrived', async () => {
      const { order } = await ok(sell({ payment: { method: 'EasyPaisa', reference: 'CTR-1' } }));
      assert.deepEqual([order.isPaid, order.paymentStatus, order.receiptNumber], [false, 'pending', undefined]);
      await cook(place, order._id);
      assert.equal(await status(as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' })), 409);
      await ok(as(cashier, 'POST', `/api/payments/orders/${order._id}/verify`));
      const second = await ok(sell({ payment: { method: 'EasyPaisa', reference: 'CTR-2', received: true } }));
      assert.equal(second.order.isPaid, true);
      assert.equal(await status(sell({ payment: { method: 'EasyPaisa', reference: 'ctr2', received: true } })), 409);
    });

    test('an online pickup paid at the counter goes into the drawer, whatever way it was going to be paid', async () => {
      await ok(openShift());
      const cash = await place.order({ orderType: 'pickup' });
      await cook(place, cash._id);
      await ok(as(cashier, 'PUT', `/api/orders/${cash._id}/status`, { status: 'DELIVERED' }));
      const transfer = await place.order({ orderType: 'pickup', paymentMethod: 'EasyPaisa', paymentReference: 'NEVER-SENT' });
      await ok(pay(transfer._id, { method: 'cash' }));
      const delivery = await place.order();
      assert.equal(await status(pay(delivery._id, { method: 'cash' })), 409, 'the rider collects this one');
      assert.equal((await ok(close(2000))).difference, 0); // 1000 float + 500 + 500
    });

    test('handing over a cash pickup needs an open shift, so no cash is lost track of', async () => {
      const order = await place.order({ orderType: 'pickup' });
      await cook(place, order._id);
      const refused = await as(cashier, 'PUT', `/api/orders/${order._id}/status`, { status: 'DELIVERED' });
      assert.equal(refused.status, 409);
      assert.match(refused.body.message, /shift/i);
    });
  });

  describe('Shifts', () => {
    test('one open shift per person, even when opened twice at once', async () => {
      assert.deepEqual(tally(await Promise.all([1, 2, 3].map(() => openShift()))), { 201: 1, 409: 2 });
      await ok(openShift(manager));
      assert.equal(await status(openShift(place.chef)), 403);
      assert.equal(await status(openShift(place.admin, -5)), 400);
    });

    test('expected cash counts the float, sales, money added and taken, and cash refunds', async () => {
      await ok(openShift());
      const { order } = await ok(cashSale());
      await ok(sell({ payment: { method: 'EasyPaisa', reference: 'TRF-1', received: true } })); // not cash
      const move = (type, amount, reason = 'Milk') => as(cashier, 'POST', '/api/shifts/current/movements', { type, amount, reason });
      await ok(move('out', 200));
      await ok(move('in', 50, 'Coins'));
      assert.equal(await status(move('out', 10, '')), 400);
      assert.equal(await status(move('out', -10)), 400);
      const [drawer] = (await ok(as(manager, 'GET', '/api/shifts?status=open'))).shifts;
      await ok(as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { amount: 300, reason: 'Wrong dish', method: 'cash', shiftId: drawer._id }));
      const closed = await ok(close(1550));
      assert.deepEqual([closed.expectedCash, closed.difference, closed.status], [1550, 0, 'closed']);
      assert.deepEqual(closed.totals, { cashSales: 1000, settlements: 0, paidIn: 50, paidOut: 200, cashRefunds: 300 });
    });

    test('a cash refund must come out of a drawer', async () => {
      await ok(openShift());
      const { order } = await ok(cashSale());
      const refund = (body = {}) => as(manager, 'POST', `/api/payments/orders/${order._id}/refund`, { amount: 100, reason: 'Late', method: 'cash', ...body });
      assert.equal(await status(refund()), 409);
      await ok(close(2000));
      const [shut] = (await ok(as(manager, 'GET', '/api/shifts'))).shifts;
      assert.equal(await status(refund({ shiftId: shut._id })), 409, 'that shift is closed');
    });

    test('the cashier counts before seeing what was expected, and cannot count again', async () => {
      await ok(openShift());
      await ok(cashSale());
      const mine = await ok(as(cashier, 'GET', '/api/shifts/current'));
      assert.equal(JSON.stringify(mine).includes('expected') || 'totals' in mine.shift, false);
      const { shift: { _id } } = mine;
      assert.equal('totals' in (await ok(as(cashier, 'GET', `/api/shifts/${_id}`))).shift, false);
      const closed = await ok(close(1900));
      assert.deepEqual([closed.difference, closed.status], [-100, 'review']);
      assert.equal(await status(close(2000)), 409);
    });

    test('a difference needs a reason and someone else to approve it', async () => {
      await ok(openShift(manager));
      const { _id } = await ok(close(900, manager));
      const approve = (who, note = 'Checked') => as(who, 'POST', `/api/shifts/${_id}/approve`, { note });
      assert.equal(await status(approve(place.admin)), 409, 'no reason was given yet');
      const explain = (who, reason) => as(who, 'POST', `/api/shifts/${_id}/reason`, { reason });
      assert.equal(await status(explain(cashier, 'Not mine')), 404);
      await ok(explain(manager, 'Gave wrong change'));
      assert.equal(await status(approve(manager)), 403);
      assert.equal(await status(approve(cashier)), 403);
      await ok(approve(place.admin));
      const { shift } = await ok(as(place.admin, 'GET', `/api/shifts/${_id}`));
      assert.deepEqual([shift.status, shift.difference, shift.reason, shift.approvedBy._id], ['closed', -100, 'Gave wrong change', place.admin.id]);
      const actions = (await ok(as(place.admin, 'GET', '/api/audit?area=shift'))).entries.map((e) => e.action);
      assert.deepEqual(actions, ['shift.approved', 'shift.closed']);
    });

    test('a sale and a close at the same moment always agree', async () => {
      for (let round = 0; round < 4; round += 1) {
        await ok(openShift());
        const [closed, ...sales] = await Promise.all([close(1000), cashSale(), cashSale()]);
        const inShift = sales.filter((s) => s.status === 201).length;
        assert.ok(sales.every((s) => [201, 409].includes(s.status)), JSON.stringify(tally(sales)));
        assert.equal(closed.body.expectedCash, 1000 + inShift * 1000);
        const { shift } = await ok(as(place.admin, 'GET', `/api/shifts/${closed.body._id}`));
        assert.equal(await mongoose.connection.collection('payments').countDocuments({ shift: new mongoose.Types.ObjectId(shift._id) }), inShift);
      }
    });

    test('a cashier sees only their own shifts', async () => {
      await ok(openShift());
      await ok(openShift(manager));
      assert.equal((await ok(as(cashier, 'GET', '/api/shifts'))).total, 1);
      const all = await ok(as(manager, 'GET', '/api/shifts'));
      assert.equal(all.total, 2);
      const other = all.shifts.find((s) => s.cashier._id === manager.id);
      assert.equal(await status(as(cashier, 'GET', `/api/shifts/${other._id}`)), 404);
    });
  });
});
