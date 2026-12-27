// More than one branch, on a real MongoDB: who sees what, and where orders go.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, employ, open, ok, status, cook, person, socket, mongoose } = require('./helpers/restaurant');

describe('Branches', { skip: real ? false : skipNote }, () => {
  let place; let north; let main; let up;
  const add = (body, who = place.admin) => as(who, 'POST', '/api/branches', body);
  const at = (branch, who = place.admin) => ({ ...who, branch });
  beforeEach(async () => {
    place = await open();
    north = await ok(add({ name: 'North', address: '1 Hill Road', phone: '0421234567' }));
    main = await employ(await person('manager', 'mainmanager'), 'Manager');
    up = await employ(await person('manager', 'northmanager'), 'Manager', { branch: north._id });
  });

  test('the owner adds and names branches; the first one needs no set-up', async () => {
    const list = await ok(as(null, 'GET', '/api/branches'));
    assert.deepEqual(list.branches.map((b) => [b._id, b.name, b.isMain, b.isPaused]), [['main', 'Main branch', true, false], [north._id, 'North', false, false]]);
    await ok(as(place.admin, 'PUT', '/api/branches/main', { name: 'Old Town' }));
    assert.equal((await ok(as(null, 'GET', '/api/branches'))).branches[0].name, 'Old Town');
    assert.equal(await status(add({ name: ' north ' })), 409);
    assert.equal(await status(add({ name: '' })), 400);
    assert.equal(await status(add({ name: 'South' }, main)), 403);
    assert.equal(await status(as(place.admin, 'PUT', '/api/branches/main', { isActive: false })), 409);
  });

  test('staff see and change only their own branch; the owner sees all, or one', async () => {
    const one = await ok(as(main, 'POST', '/api/tables', { number: '1', seats: 4 }));
    const two = await ok(as(up, 'POST', '/api/tables', { number: '1', seats: 2 })); // the same number, elsewhere
    const seats = async (who) => (await ok(as(who, 'GET', '/api/tables'))).tables.map((t) => t.seats).sort();
    assert.deepEqual([await seats(main), await seats(up), await seats(place.admin)], [[4], [2], [2, 4]]);
    assert.deepEqual([await seats(at('main')), await seats(at(north._id)), await seats(at('all'))], [[4], [2], [2, 4]]);
    assert.equal(await status(as(main, 'PUT', `/api/tables/${two._id}`, { seats: 9 })), 404);
    assert.deepEqual(await seats({ ...main, branch: north._id }), [4], 'staff cannot choose another branch');

    const { order } = await ok(as(up, 'POST', `/api/tables/${two._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] }));
    const orders = async (who) => (await ok(as(who, 'GET', '/api/orders?page=1'))).orders.map((o) => o._id);
    assert.deepEqual([await orders(main), await orders(up), await orders(place.admin)], [[], [order._id], [order._id]]);
    assert.equal(await status(as(main, 'GET', `/api/orders/${order._id}`)), 404);
    assert.equal(await status(as(main, 'POST', `/api/tables/${one._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] })), 201);
  });

  test('money belongs to the branch that sold the food', async () => {
    const two = await ok(as(up, 'POST', '/api/tables', { number: '1', seats: 2 }));
    const { order } = await ok(as(up, 'POST', `/api/tables/${two._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 2 }] }));
    await ok(as(up, 'POST', '/api/shifts', { openingFloat: 0 }));
    await ok(as(up, 'POST', `/api/pos/orders/${order._id}/pay`, { method: 'cash' }));
    await ok(as(up, 'POST', '/api/expenses', { title: 'Milk', amount: 100, category: 'Ingredients', paidFrom: 'drawer', requestId: 'milk' }));
    const day = async (who) => (await ok(as(who, 'GET', '/api/finance/days/today'))).figures;
    const [there, here, all] = [await day(up), await day(main), await day(place.admin)];
    assert.deepEqual([there.sales.received, here.sales.received, all.sales.received], [1000, 0, 1000]);
    assert.deepEqual([there.expenses.total, here.expenses.total, all.expenses.total], [100, 0, 100]);
    const { rows } = await ok(as(place.admin, 'GET', '/api/branches/compare?date=' + (await ok(as(null, 'GET', '/api/settings'))).businessDate));
    assert.deepEqual(rows.map((r) => [r.branch.name, r.net, r.orders, r.expenses]), [['Main branch', 0, 0, 0], ['North', 1000, 1, 100]]);
    assert.equal(await status(as(main, 'GET', '/api/branches/compare')), 403);
  });

  test('a day is closed for the whole restaurant, not by one branch', async () => {
    const { today } = await ok(as(up, 'GET', '/api/finance/days/today'));
    assert.equal((await ok(as(up, 'GET', '/api/finance/days/today'))).onePart, true);
    assert.equal(await status(as(up, 'POST', '/api/finance/closings', { day: today })), 403);
    assert.equal(await status(as(at('main'), 'POST', '/api/finance/closings', { day: today })), 403);
    assert.equal(await status(as(up, 'GET', '/api/finance/closings')), 403);
    assert.equal(await status(as(place.admin, 'POST', '/api/finance/closings', { day: today, reasons: {} })), 201);
  });

  test('an online order goes to the branch of its area, or the one chosen for pickup', async () => {
    const zone = await ok(as(place.admin, 'POST', '/api/zones', { name: 'Hill', areas: ['Hill'], fee: 50, branchId: north._id }));
    assert.equal(zone.branchId ?? zone.branch, north._id);
    const far = await place.order({ shippingAddress: { phoneNumber: '03001112222', address: 'House 1', area: 'Hill' } });
    const pickup = (branchId) => place.tryOrder({ orderType: 'pickup', branchId });
    assert.equal((await pickup()).status, 400, 'must say where');
    const near = await ok(pickup('main'));
    const there = await ok(pickup(north._id));
    const seen = async (who) => (await ok(as(who, 'GET', '/api/orders?page=1'))).orders.map((o) => o._id).sort();
    assert.deepEqual(await seen(up), [far._id, there._id].sort());
    assert.deepEqual(await seen(main), [near._id]);
  });

  test('a rider delivers for their own branch only', async () => {
    await employ(place.rider, 'Rider', { branch: north._id });
    const order = await place.order();
    await cook(place, order._id);
    assert.equal(await status(as(main, 'PUT', `/api/orders/${order._id}/rider`, { riderId: place.rider.id })), 409);
    assert.notEqual(await status(as(place.rider, 'POST', `/api/rider/claim/${order._id}`)), 200);
    assert.deepEqual((await ok(as(main, 'GET', '/api/delivery/riders'))).riders, []);
    assert.equal((await ok(as(up, 'GET', '/api/delivery/riders'))).riders.length, 1);
  });

  test('bookings use the tables of the chosen branch', async () => {
    await ok(as(up, 'POST', '/api/tables', { number: '1', seats: 2 }));
    const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const free = (branchId) => as(place.customer, 'GET', `/api/reservations/availability?date=${date}&time=19:00&guests=2${branchId ? `&branchId=${branchId}` : ''}`);
    assert.equal(await status(free()), 400);
    assert.equal(await status(free(north._id)), 200);
    const { _id } = await ok(as(place.customer, 'POST', '/api/reservations', { reservationDate: date, reservationTime: '19:00', numberOfGuests: 2, guestName: 'Guest', phone: '03001112222', branchId: north._id }));
    assert.equal(String((await mongoose.connection.collection('reservations').findOne({ _id: new mongoose.Types.ObjectId(_id) })).branch), north._id);
  });

  test('live updates about an order stay in its branch', async () => {
    const [here, there] = [await socket(main.token), await socket(up.token)];
    const { _id } = await ok(place.tryOrder({ orderType: 'pickup', branchId: north._id }));
    await new Promise((r) => setTimeout(r, 500));
    const heard = (client) => client.payloads.some((p) => JSON.stringify(p.payload || '').includes('orderItems') && JSON.stringify(p.payload).includes(_id));
    assert.deepEqual([heard(here), heard(there)], [false, true]);
    here.close(); there.close();
  });

  describe('Stopping online orders', () => {
    const pause = (id, who, isPaused = true, reason = 'The kitchen is full') => as(who, 'POST', `/api/branches/${id}/ordering`, { isPaused, reason });
    test('a manager stops and starts them for their own branch, and customers see why', async () => {
      assert.equal(await status(pause('main', up)), 403);
      assert.equal(await status(pause('main', await person('cashier'))), 403);
      await ok(pause('main', main));
      const refused = await place.tryOrder();
      assert.equal(refused.status, 400);
      assert.match(refused.body.message, /not taking online orders right now: The kitchen is full/);
      const quote = await ok(as(place.customer, 'POST', '/api/orders/quote', { orderItems: [{ product: String(place.dish._id), qty: 1 }], orderType: 'pickup', branchId: 'main', paymentMethod: 'cod' }));
      assert.match(quote.problem, /kitchen is full/);
      await ok(place.tryOrder({ orderType: 'pickup', branchId: north._id })); // the other one goes on
      const table = await ok(as(main, 'POST', '/api/tables', { number: '1', seats: 2 }));
      await ok(as(main, 'POST', `/api/tables/${table._id}/orders`, { orderItems: [{ product: String(place.dish._id), qty: 1 }] })); // guests who are here
      await ok(pause('main', main, false));
      await place.order();
      assert.equal((await ok(as(main, 'GET', '/api/audit?area=branch'))).entries.filter((e) => e.action === 'branch.ordering').length, 2);
    });
  });

  test('a branch closes only when nothing is left there', async () => {
    const shut = () => as(place.admin, 'PUT', `/api/branches/${north._id}`, { isActive: false });
    assert.equal(await status(shut()), 409, 'staff');
    await ok(as(place.admin, 'PUT', `/api/staff/${up.staffId}`, { branchId: 'main' }));
    await ok(shut());
    assert.equal((await ok(as(null, 'GET', '/api/branches'))).branches.length, 1);
    assert.equal(await status(place.tryOrder({ orderType: 'pickup', branchId: north._id })), 400);
    await place.order({ orderType: 'pickup' }); // one place again: no need to choose
  });

  test('moving someone takes effect at once, but not in the middle of their work', async () => {
    const move = (branchId) => as(place.admin, 'PUT', `/api/staff/${main.staffId}`, { branchId });
    await ok(as(main, 'POST', '/api/shifts', { openingFloat: 0 }));
    assert.equal(await status(move(north._id)), 409);
    await ok(as(main, 'POST', '/api/shifts/current/close', { countedCash: 0 }));
    await ok(move(north._id));
    await ok(as(up, 'POST', '/api/tables', { number: '7', seats: 2 }));
    assert.deepEqual((await ok(as(main, 'GET', '/api/tables'))).tables.map((t) => t.number), ['7']);
    const names = async (who) => (await ok(as(who, 'GET', '/api/staff?limit=50'))).staff.map((s) => s.name).sort();
    assert.deepEqual(await names(up), ['mainmanager', 'northmanager']);
    const { staff } = await ok(as(up, 'POST', '/api/staff', { name: 'Helper', email: 'helper@example.test', phone: '03009998887', role: 'Chef' }));
    assert.equal(staff.branch, north._id, 'a manager adds people to their own branch');
  });
});
