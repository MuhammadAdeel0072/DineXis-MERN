// Slice E on a real MongoDB: manager and cashier access, invitations, audit.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, load, cook, person, request, login, mongoose } = require('./helpers/restaurant');

const NEW = { name: 'Sara Khan', email: 'sara@example.test', phone: '03001231234' };

describe('Roles', { skip: real ? false : skipNote }, () => {
  let place; let manager; let cashier;
  beforeEach(async () => {
    place = await open();
    manager = await person('manager');
    cashier = await person('cashier');
  });
  const reach = async (who, list) => Object.fromEntries(await Promise.all(list.map(async (url) => [url, await status(as(who, 'GET', url))])));
  const accept = async (email, password = 'a-new-password') => {
    const { otp } = await mongoose.connection.collection('otps').findOne({ email });
    return ok(request('POST', '/api/auth/staff/setup-password', { body: { email, otp, password } }));
  };

  test('signing in tells the apps what the person may do', async () => {
    const { body } = await login(cashier.email, 'cashier-password');
    assert.equal(body.role, 'cashier');
    assert.ok(body.permissions.includes('pos.use') && !body.permissions.includes('payments.refund'));
    assert.deepEqual((await ok(as(cashier, 'GET', '/api/auth/profile'))).permissions, body.permissions);
    assert.deepEqual((await ok(as(place.admin, 'GET', '/api/auth/profile'))).permissions, ['*']);
    assert.deepEqual((await ok(as(place.customer, 'GET', '/api/auth/profile'))).permissions, []);
  });

  test('each role reaches only its own screens, and a refusal does not sign staff out', async () => {
    const urls = ['/api/orders?page=1', '/api/payments', '/api/inventory', '/api/staff', '/api/audit', '/api/reports/sales',
      '/api/reports/finance', '/api/reports/staff', '/api/reports/daily-closing', '/api/analytics/dashboard', '/api/admin/users', '/api/staff/dashboard/stats', '/api/chef/orders', '/api/rider/available'];
    const pattern = (seen) => urls.map((url) => seen[url]);
    assert.deepEqual(pattern(await reach(manager, urls)), [200, 200, 200, 200, 200, 200, 403, 403, 403, 403, 403, 403, 403, 403]);
    assert.deepEqual(pattern(await reach(cashier, urls)), [200, 200, 403, 403, 403, 403, 403, 403, 403, 403, 403, 403, 403, 403]);
    assert.deepEqual(pattern(await reach(place.admin, urls)), urls.map(() => 200));
    for (const who of [place.chef, place.rider, place.customer]) {
      const seen = await reach(who, urls.slice(0, 12));
      assert.ok(Object.values(seen).every((code) => code === 401 || code === 403), JSON.stringify(seen));
    }
  });

  test('money, prices and settings stay with those allowed to change them', async () => {
    const dish = `/api/products/${place.dish._id}`;
    assert.equal(await status(as(cashier, 'PUT', dish, { price: 1 })), 403);
    await ok(as(manager, 'PUT', dish, { price: 600 }));
    assert.equal(await status(as(manager, 'PUT', '/api/settings', { deliveryFee: 1 })), 403);
    assert.equal(await status(as(manager, 'PUT', '/api/payments/config', { easypaisaNumber: '03001112223' })), 403);
    assert.equal(await status(as(manager, 'PUT', `/api/admin/users/${cashier.id}/role`, { role: 'admin' })), 403);
    await ok(as(cashier, 'PATCH', `${dish}/availability`, { isAvailable: false }));
  });

  test('a cashier hands over pickups but does not run or cancel orders', async () => {
    const delivery = await place.order();
    const pickup = await place.order({ orderType: 'pickup' });
    assert.equal(await status(as(cashier, 'PUT', `/api/orders/${pickup._id}/status`, { status: 'PREPARING' })), 403);
    assert.equal(await status(as(cashier, 'POST', `/api/orders/${pickup._id}/cancel`, { reason: 'No reason' })), 404);
    await cook(place, pickup._id);
    await cook(place, delivery._id);
    assert.equal(await status(as(cashier, 'PUT', `/api/orders/${delivery._id}/status`, { status: 'DELIVERED' })), 403);
    const steps = (await ok(as(cashier, 'GET', '/api/orders?page=1'))).orders.map((o) => [o._id, o.nextStatuses]);
    assert.deepEqual(new Map(steps), new Map([[delivery._id, []], [pickup._id, ['DELIVERED']]]));
    await ok(as(manager, 'POST', `/api/orders/${delivery._id}/cancel`, { reason: 'Kitchen closed' }));
    assert.equal((await load(delivery._id)).status, 'CANCELLED');
  });

  test('the kitchen does not receive phone numbers, addresses or payment references', async () => {
    await place.order();
    const [order] = await ok(as(place.chef, 'GET', '/api/chef/orders'));
    assert.deepEqual([order.shippingAddress?.phoneNumber, order.shippingAddress?.address], [undefined, undefined]);
    assert.equal(order.orderItems[0].name, 'Karahi');
  });

  test('access ends the moment a manager is made inactive, and leave stops work', async () => {
    const staff = await ok(as(place.admin, 'POST', '/api/staff', { name: 'manager', email: manager.email, phone: '1', role: 'Manager' }));
    const set = (value) => ok(as(place.admin, 'PUT', `/api/staff/${staff.staff._id}`, { status: value }));
    await set('On Leave');
    assert.equal(await status(as(manager, 'GET', '/api/payments')), 403);
    await set('Inactive');
    assert.equal(await status(as(manager, 'GET', '/api/auth/profile')), 401);
  });

  describe('Invitations', () => {
    test('a manager adds and invites people below them, without seeing or setting salaries', async () => {
      const add = (role, extra) => as(manager, 'POST', '/api/staff', { ...NEW, role, ...extra });
      assert.equal(await status(add('Manager')), 403);
      assert.equal(await status(add('Admin')), 403);
      const added = await ok(add('Cashier', { salary: 90000, status: 'Inactive' }));
      assert.deepEqual([added.requiresOnboarding, added.staff.salary, added.staff.status], [true, undefined, 'Active']);
      assert.equal((await mongoose.connection.collection('staffs').findOne({ email: NEW.email })).salary.base, 0);
      const list = await ok(as(manager, 'GET', '/api/staff'));
      assert.deepEqual(list.staff.map((s) => [s.email, s.salary, s.login]), [[NEW.email, undefined, 'invited']]);
      assert.equal((await accept(NEW.email)).role, 'cashier');
      const { body } = await login(NEW.email, 'a-new-password');
      assert.equal(await status(as(body, 'GET', '/api/orders?page=1')), 200);
      const id = list.staff[0]._id;
      for (const [method, url, data] of [['PUT', `/api/staff/${id}`, { role: 'Manager' }], ['DELETE', `/api/staff/${id}`], ['PUT', `/api/staff/${id}/salary`, { base: 1 }], ['GET', `/api/staff/${id}`]]) {
        assert.equal(await status(as(manager, method, url, data)), 403, `${method} ${url}`);
      }
    });

    test('a manager cannot bring back someone the owner removed', async () => {
      const { staff } = await ok(as(place.admin, 'POST', '/api/staff', { ...NEW, role: 'Cashier' }));
      await ok(as(place.admin, 'DELETE', `/api/staff/${staff._id}`));
      assert.equal(await status(as(manager, 'POST', '/api/staff', { ...NEW, role: 'Cashier' })), 403);
    });

    test('managers recorded before they could sign in get access only when invited', async () => {
      const { insertedId } = await mongoose.connection.collection('staffs').insertOne({
        ...NEW, role: 'Manager', status: 'Active', isDeleted: false, salary: { base: 5 }, attendance: [], shifts: [], createdAt: new Date(),
      });
      assert.equal((await ok(as(place.admin, 'GET', '/api/staff'))).staff[0].login, 'none');
      const invite = (by) => as(by, 'POST', `/api/staff/${insertedId}/invite`);
      assert.equal(await status(invite(manager)), 403, 'not someone at their own level');
      assert.equal(await status(invite(cashier)), 403);
      assert.equal((await ok(invite(place.admin))).emailSent, true);
      await ok(invite(place.admin)); // sent again
      assert.equal((await accept(NEW.email)).role, 'manager');
      assert.equal(await status(invite(place.admin)), 400, 'already signs in');
    });

    test('a waiter recorded before waiters could sign in is invited like anyone', async () => {
      const { insertedId } = await mongoose.connection.collection('staffs').insertOne({ ...NEW, role: 'Waiter', status: 'Active', isDeleted: false, createdAt: new Date() });
      await ok(as(manager, 'POST', `/api/staff/${insertedId}/invite`));
      assert.equal((await accept(NEW.email)).role, 'waiter');
    });
  });

  test('changes to access, prices and settings are recorded, and salaries stay private', async () => {
    const { staff } = await ok(as(place.admin, 'POST', '/api/staff', { ...NEW, role: 'Rider' }));
    await ok(as(place.admin, 'PUT', `/api/staff/${staff._id}/salary`, { base: 40000 }));
    await ok(as(place.admin, 'PUT', `/api/staff/${staff._id}`, { role: 'Cashier' }));
    await ok(as(place.admin, 'DELETE', `/api/staff/${staff._id}`));
    await ok(as(place.admin, 'PUT', `/api/admin/users/${cashier.id}/role`, { role: 'rider' }));
    await ok(as(place.admin, 'PUT', '/api/settings', { deliveryFee: 120 }));
    await ok(as(manager, 'PUT', `/api/products/${place.dish._id}`, { price: 650 }));
    const actions = async (who, query = '') => (await ok(as(who, 'GET', `/api/audit${query}`))).entries.map((e) => e.action);
    assert.deepEqual(await actions(place.admin), ['menu.price', 'settings.changed', 'access.role', 'staff.removed', 'staff.updated', 'staff.salary', 'staff.added']);
    assert.ok(!(await actions(manager)).includes('staff.salary'));
    assert.deepEqual(await actions(place.admin, '?area=settings'), ['settings.changed']);
    const { entries, total } = await ok(as(place.admin, 'GET', '/api/audit?limit=2&page=2'));
    assert.deepEqual([entries.length, total], [2, 7]);
    assert.equal(await status(as(place.admin, 'DELETE', '/api/audit')), 404);
  });

  test('a cancellation by staff is recorded with its reason, one by the customer is not', async () => {
    const [byStaff, byCustomer] = [await place.order(), await place.order()];
    await ok(as(place.admin, 'POST', `/api/orders/${byStaff._id}/cancel`, { reason: 'Kitchen closed' }));
    await ok(as(place.customer, 'POST', `/api/orders/${byCustomer._id}/cancel`));
    const { entries } = await ok(as(place.admin, 'GET', '/api/audit?area=order'));
    assert.deepEqual(entries.map((e) => [e.action, e.actorRole, e.entityId]), [['order.cancelled', 'admin', String(byStaff._id)]]);
    assert.match(entries[0].summary, new RegExp(`${byStaff.orderNumber}.*Kitchen closed`));
  });

  test('a change that fails leaves no audit entry', async () => {
    await status(as(place.admin, 'PUT', `/api/admin/users/${place.admin.id}/role`, { role: 'chef' }));
    assert.equal(await mongoose.connection.collection('auditlogs').countDocuments({}), 0);
  });
});
