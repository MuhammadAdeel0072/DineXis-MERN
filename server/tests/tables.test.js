// Tables and the bills on them, on a real MongoDB.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, tally, person, mongoose } = require('./helpers/restaurant');

describe('Tables', { skip: real ? false : skipNote }, () => {
  let place; let cashier; let manager; let four; let five; let naan;
  beforeEach(async () => {
    place = await open();
    cashier = await person('cashier');
    manager = await person('manager');
    naan = await place.product({ name: 'Naan', price: 50 });
    four = await ok(as(manager, 'POST', '/api/tables', { number: '4', seats: 4, area: 'Hall' }));
    five = await ok(as(manager, 'POST', '/api/tables', { number: '5', seats: 2 }));
    await ok(as(place.admin, 'PUT', '/api/payments/config', { easypaisaNumber: '03451112223' }));
  });
  const line = (dish, qty = 1, extra = {}) => ({ product: String(dish._id), qty, ...extra });
  const send = (table, items, extra = {}, who = cashier) => as(who, 'POST', `/api/tables/${table._id}/orders`, { orderItems: items, ...extra });
  const bill = (id, action, body, who = cashier) => as(who, 'POST', `/api/tables/bills/${id}/${action}`, body);
  const openShift = (who = cashier) => ok(as(who, 'POST', '/api/shifts', { openingFloat: 0 }));
  const pay = (id, body = { method: 'cash' }, who = cashier) => as(who, 'POST', `/api/pos/orders/${id}/pay`, body);
  const finish = (id, who = cashier) => as(who, 'PUT', `/api/orders/${id}/status`, { status: 'DELIVERED' });
  const cookAll = (id) => ok(as(place.chef, 'PATCH', '/api/chef/order/status', { id, status: 'READY_FOR_DELIVERY' }));
  const list = async (who = cashier) => Object.fromEntries((await ok(as(who, 'GET', '/api/tables'))).tables.map((t) => [t.number, t]));
  const names = (order) => order.orderItems.map((i) => `${i.qty} ${i.name}`);

  describe('Setting up', () => {
    test('managers keep the list of tables; numbers are unique', async () => {
      assert.deepEqual((await ok(as(cashier, 'GET', '/api/tables'))).tables.map((t) => [t.number, t.seats, t.area, t.state]), [['4', 4, 'Hall', 'free'], ['5', 2, '', 'free']]);
      assert.equal(await status(as(manager, 'POST', '/api/tables', { number: ' 4 ', seats: 2 })), 409);
      for (const body of [{ seats: 2 }, { number: '6' }, { number: '6', seats: 0 }, { number: '6', seats: 1.5 }]) assert.equal(await status(as(manager, 'POST', '/api/tables', body)), 400);
      await ok(as(manager, 'PUT', `/api/tables/${five._id}`, { number: 'Garden 1', seats: 6 }));
      assert.equal(await status(as(manager, 'PUT', `/api/tables/${five._id}`, { number: '4' })), 409);
      assert.equal((await list())['Garden 1'].seats, 6);
    });

    test('a cashier uses tables but does not set them up; others see none', async () => {
      assert.equal(await status(as(cashier, 'POST', '/api/tables', { number: '9', seats: 2 })), 403);
      assert.equal(await status(as(cashier, 'DELETE', `/api/tables/${four._id}`)), 403);
      for (const who of [place.chef, place.rider, place.customer]) assert.equal(await status(as(who, 'GET', '/api/tables')), 403);
    });

    test('a table with guests cannot be removed or taken out of use', async () => {
      const { order } = await ok(send(four, [line(naan)]));
      assert.equal(await status(as(manager, 'DELETE', `/api/tables/${four._id}`)), 409);
      assert.equal(await status(as(manager, 'PUT', `/api/tables/${four._id}`, { inUse: false })), 409);
      await ok(as(manager, 'PUT', `/api/tables/${five._id}`, { inUse: false }));
      assert.equal((await list())['5'].state, 'out_of_use');
      assert.equal(await status(send(five, [line(naan)])), 409);
      await ok(as(manager, 'DELETE', `/api/tables/${five._id}`));
      assert.equal((await load(order._id)).tableLabel, '4');
    });
  });

  describe('Ordering', () => {
    test('the first order opens a bill, and the table shows as occupied', async () => {
      const { order, created } = await ok(send(four, [line(place.dish, 2)], { guests: 3, customerName: 'Bilal' }));
      assert.deepEqual([created, order.orderType, order.tableLabel, order.guests, order.status, order.totalPrice, order.isPaid], [true, 'dine-in', '4', 3, 'RECEIVED', 1000, false]);
      const seen = (await list())['4'];
      assert.deepEqual([seen.state, seen.bills.length, seen.bills[0].totalPrice, seen.bills[0].orderNumber], ['occupied', 1, 1000, order.orderNumber]);
    });

    test('more dishes join the same bill, and only they go to the kitchen', async () => {
      const { order } = await ok(send(four, [line(place.dish)]));
      await cookAll(order._id);
      await ok(bill(order._id, 'served'));
      assert.deepEqual(await ok(as(place.chef, 'GET', '/api/chef/orders')), [], 'nothing left to cook');
      const more = await ok(send(four, [line(naan, 3, { notes: 'Hot' })]));
      assert.deepEqual([more.created, more.order._id, more.order.status, more.order.totalPrice], [false, order._id, 'PREPARING', 650]);
      const [ticket] = await ok(as(place.chef, 'GET', '/api/chef/orders'));
      assert.deepEqual(ticket.orderItems.map((i) => [i.name, i.status, i.round]), [['Naan', 'pending', 2]]);
      const done = await cookAll(order._id);
      assert.deepEqual(done.orderItems.map((i) => i.status), ['served', 'ready']);
    });

    test('two people editing one table never lose an item', async () => {
      const dishes = await Promise.all(Array.from({ length: 8 }, (_, i) => place.product({ name: `Dish ${i}`, price: 10 })));
      const all = await Promise.all(dishes.map((dish, i) => send(four, [line(dish)], {}, i % 2 ? cashier : manager)));
      assert.deepEqual(tally(all), { 200: 7, 201: 1 });
      const [seen] = (await list())['4'].bills;
      const order = await load(seen._id);
      assert.deepEqual(order.orderItems.map((i) => i.name).sort(), dishes.map((d) => d.name));
      assert.equal(order.totalPrice, 80);
    });

    test('a double tap sends the dishes once', async () => {
      const taps = () => Promise.all([1, 2, 3].map(() => ok(send(four, [line(naan)], { requestId: 'tap' }))));
      await taps();
      await ok(send(four, [line(naan, 2)], { requestId: 'other' }));
      await taps();
      const orders = await mongoose.connection.collection('orders').find({}).toArray();
      assert.deepEqual(orders.map(names), [['1 Naan', '2 Naan']]);
    });

    test('counted dishes are taken with each round; a sold-out one changes nothing', async () => {
      await ok(as(place.admin, 'PUT', `/api/inventory/${naan._id}/tracking`, { trackStock: true, count: 5 }));
      const left = async () => (await ok(as(cashier, 'GET', `/api/products/${naan._id}`))).countInStock;
      const { order } = await ok(send(four, [line(naan, 2)]));
      await ok(send(four, [line(naan, 2)]));
      assert.equal(await status(send(four, [line(place.dish), line(naan, 2)])), 409);
      assert.deepEqual([await left(), names(await load(order._id))], [1, ['2 Naan', '2 Naan']]);
      await ok(as(manager, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Guests left' }));
      assert.equal(await left(), 5);
      assert.equal((await list())['4'].state, 'free');
    });

    test('the counter uses the same tables, and refuses one that does not exist', async () => {
      const sell = (fields) => as(cashier, 'POST', '/api/pos/orders', { orderItems: [line(naan)], orderType: 'dine-in', ...fields });
      const { order } = await ok(sell({ tableId: four._id }));
      const again = await ok(sell({ tableLabel: '4' }));
      assert.deepEqual([again.order._id, names(again.order)], [order._id, ['1 Naan', '1 Naan']]);
      assert.equal(await status(sell({ tableLabel: '77' })), 400);
      await openShift();
      const paid = await ok(sell({ tableId: four._id, payment: { method: 'cash' } }));
      assert.notEqual(paid.order._id, order._id, 'a paid sale is a bill of its own');
      assert.equal((await list())['4'].bills.length, 2);
    });
  });

  describe('Paying', () => {
    test('a paid and finished bill frees the table', async () => {
      await openShift();
      const { order } = await ok(send(four, [line(place.dish)]));
      assert.equal(await status(finish(order._id)), 409, 'not before the food is ready');
      await cookAll(order._id);
      assert.equal(await status(finish(order._id)), 409, 'not before it is paid');
      await ok(pay(order._id));
      assert.equal((await list())['4'].state, 'occupied');
      await ok(finish(order._id));
      assert.equal((await list())['4'].state, 'free');
    });

    test('dishes ordered after paying start a new bill', async () => {
      await openShift();
      const { order } = await ok(send(four, [line(place.dish)]));
      await ok(pay(order._id));
      const next = await ok(send(four, [line(naan)]));
      assert.deepEqual([next.created, next.order.totalPrice], [true, 50]);
      assert.equal((await load(order._id)).totalPrice, 500);
      assert.equal(await status(send(four, [line(naan)], { orderId: order._id })), 409);
    });

    test('dishes added to a partly paid bill leave the right amount to pay', async () => {
      await openShift();
      const { order } = await ok(send(four, [line(place.dish)]));
      await ok(pay(order._id, { parts: [{ method: 'cash', amount: 200 }, { method: 'EasyPaisa', amount: 300, reference: 'EP-1001' }] }));
      assert.equal(await status(send(four, [line(naan)])), 409, 'a transfer is still being checked');
      await ok(as(manager, 'POST', `/api/payments/orders/${order._id}/reject`, { reason: 'Never arrived' }));
      await ok(send(four, [line(naan)]));
      const { order: paid } = await ok(pay(order._id));
      assert.deepEqual([paid.isPaid, paid.totalPrice, paid.paidAmount], [true, 550, 550]);
    });

    test('whoever took the payment cannot void the bill alone; someone else can', async () => {
      await openShift(manager);
      const { order } = await ok(send(four, [line(place.dish)], {}, manager));
      await ok(pay(order._id, { method: 'cash' }, manager));
      const cancel = (who) => as(who, 'POST', `/api/orders/${order._id}/cancel`, { reason: 'Mistake' });
      assert.equal(await status(cancel(manager)), 403);
      await ok(cancel(await person('manager', 'second')));
    });
  });

  describe('Changing', () => {
    test('a bill moves to a free table', async () => {
      const { order } = await ok(send(four, [line(naan)]));
      await ok(bill(order._id, 'move', { tableId: five._id }));
      const tables = await list();
      assert.deepEqual([tables['4'].state, tables['5'].state, tables['5'].bills[0]._id], ['free', 'occupied', order._id]);
      assert.equal((await load(order._id)).tableLabel, '5');
      const other = await ok(send(four, [line(naan)]));
      assert.equal(await status(bill(other.order._id, 'move', { tableId: five._id })), 409, 'that table has guests');
    });

    test('two bills join into one, with every dish and its stock', async () => {
      await ok(as(place.admin, 'PUT', `/api/inventory/${naan._id}/tracking`, { trackStock: true, count: 10 }));
      const a = (await ok(send(four, [line(naan, 2)]))).order;
      const b = (await ok(send(five, [line(naan, 3), line(place.dish)]))).order;
      const joined = await ok(bill(b._id, 'join', { orderId: a._id }));
      assert.deepEqual([joined._id, names(joined), joined.totalPrice], [a._id, ['2 Naan', '3 Naan', '1 Karahi'], 750]);
      const old = await load(b._id);
      assert.deepEqual([old.status, String(old.mergedInto), old.orderItems.length, old.totalPrice], ['CANCELLED', a._id, 0, 0]);
      assert.equal((await list())['5'].state, 'free');
      const { figures } = await ok(as(place.admin, 'GET', '/api/finance/days/today'));
      assert.deepEqual(figures.orders, { placed: 1, cancelled: 0 });
      await ok(as(manager, 'POST', `/api/orders/${a._id}/cancel`, { reason: 'Guests left' }));
      assert.equal((await ok(as(cashier, 'GET', `/api/products/${naan._id}`))).countInStock, 10);
    });

    test('chosen dishes split off into a bill of their own', async () => {
      const { order } = await ok(send(four, [line(naan, 3), line(place.dish)]));
      const split = await ok(bill(order._id, 'split', { items: [{ itemId: order.orderItems[0]._id, qty: 2 }] }));
      assert.deepEqual([names(split.order), split.order.totalPrice, split.order.tableLabel], [['2 Naan'], 100, '4']);
      assert.deepEqual([names(split.from), split.from.totalPrice], [['1 Naan', '1 Karahi'], 550]);
      assert.notEqual(split.order.orderNumber, split.from.orderNumber);
      assert.equal((await list())['4'].bills.length, 2);
      assert.equal(await status(send(four, [line(naan)])), 409, 'with two bills open, say which one');
      const more = await ok(send(four, [line(naan)], { orderId: split.order._id }));
      assert.equal(more.order.totalPrice, 150);
      for (const items of [[], [{ itemId: split.from.orderItems[0]._id, qty: 2 }], split.from.orderItems.map((i) => ({ itemId: i._id, qty: i.qty }))]) {
        assert.equal(await status(bill(order._id, 'split', { items })), 400);
      }
    });

    test('a sent dish is taken off only by a manager, with a reason', async () => {
      await ok(as(place.admin, 'PUT', `/api/inventory/${naan._id}/tracking`, { trackStock: true, count: 5 }));
      const { order } = await ok(send(four, [line(naan, 3), line(place.dish)]));
      const id = order.orderItems[0]._id;
      const remove = (body, who = manager) => bill(order._id, 'remove', { itemId: id, ...body }, who);
      assert.equal(await status(remove({ qty: 1, reason: 'Changed their mind' }, cashier)), 403);
      assert.equal(await status(remove({ qty: 1 })), 400);
      const after = await ok(remove({ qty: 1, reason: 'Changed their mind' }));
      assert.deepEqual([names(after), after.totalPrice], [['2 Naan', '1 Karahi'], 600]);
      const stock = async () => (await ok(as(cashier, 'GET', `/api/products/${naan._id}`))).countInStock;
      assert.equal(await stock(), 3, 'not cooked yet, so it goes back');
      await cookAll(order._id);
      await ok(remove({ qty: 1, reason: 'Burnt' }));
      assert.equal(await stock(), 3, 'cooked food is wasted');
      const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=table'));
      assert.match(entries[0].summary, /1 Naan.*Burnt/);
      await ok(remove({ qty: 1, reason: 'Sent back' }));
      assert.equal(await status(bill(order._id, 'remove', { itemId: after.orderItems[1]._id, qty: 1, reason: 'All of it' }, manager)), 409, 'the last dish: cancel the bill instead');
    });

    test('a bill with money on it is not joined, split or reduced', async () => {
      await openShift();
      const a = (await ok(send(four, [line(naan, 2), line(place.dish)]))).order;
      const b = (await ok(send(five, [line(naan)]))).order;
      await ok(pay(a._id));
      assert.equal(await status(bill(a._id, 'join', { orderId: b._id })), 409);
      assert.equal(await status(bill(b._id, 'join', { orderId: a._id })), 409);
      assert.equal(await status(bill(a._id, 'split', { items: [{ itemId: a.orderItems[0]._id, qty: 1 }] })), 409);
      assert.equal(await status(bill(a._id, 'remove', { itemId: a.orderItems[0]._id, qty: 1, reason: 'Mistake' }, manager)), 409);
    });

    test('dishes sent while the bill moves are not lost', async () => {
      const { order } = await ok(send(four, [line(place.dish)]));
      const [moved, more] = await Promise.all([bill(order._id, 'move', { tableId: five._id }), send(four, [line(naan)])]);
      assert.equal(moved.status, 200);
      assert.ok(more.status < 300);
      const all = await mongoose.connection.collection('orders').find({}).toArray();
      assert.deepEqual(all.flatMap(names).sort(), ['1 Karahi', '1 Naan']);
    });
  });

  test('the closing lists tables that still have guests', async () => {
    await ok(send(four, [line(naan)]));
    const { checks } = await ok(as(place.admin, 'GET', '/api/finance/days/today'));
    assert.deepEqual(checks.map((c) => [c.key, c.count, c.amount]), [['open_tables', 1, 50]]);
  });
});
