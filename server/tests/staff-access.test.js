// Staff access rules: invitations, leave, last admin, tokens, live sockets, and
// the customer workflows that must keep working. Run from the repository root:
//   node --test server/tests/staff-access.test.js
const { test, describe, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const {
  User, Staff, request, login, latestCode, reset, mounts, mail, disconnected,
} = require('./helpers/testApp');
const jwt = require('jsonwebtoken'); // the stand-in, through the test loader
const { onlyAdmin } = require('../middleware/adminMiddleware');
const Product = require('../models/Product');
const Order = require('../models/Order');
const realSockets = require('../services/socketService.js');

const ADMIN = 'admin@example.test';
const CHEF = 'chef@example.test';
const CUSTOMER = 'customer@example.test';
let adminToken;

const addStaff = (email, role, extra = {}) => request('POST', '/api/staff', {
  token: adminToken, body: { name: 'Test Person', email, phone: '0000', role, ...extra },
});
const acceptInvite = (email, password, otp = latestCode(email)) => request(
  'POST', '/api/auth/staff/setup-password', { body: { email, otp, password } },
);
const staffUrl = async (email) => `/api/staff/${(await Staff.findOne({ email }))._id}`;
const editStaff = async (email, body, token = adminToken) => request('PUT', await staffUrl(email), { token, body });
const removeStaff = async (email, token = adminToken) => request('DELETE', await staffUrl(email), { token });
const onboard = async (email, role) => {
  assert.equal((await addStaff(email, role)).status, 201, 'setup: invite');
  const res = await acceptInvite(email, 'staff-password');
  assert.equal(res.status, 200, 'setup: accept invitation');
  return res.body.token;
};
const codeLogin = async (email) => {
  await request('POST', '/api/auth/send-otp', { body: { email } });
  return request('POST', '/api/auth/verify-otp', { body: { email, otp: latestCode(email) } });
};
const registerCustomer = async () => {
  const res = await request('POST', '/api/auth/register', {
    body: { firstName: 'Cara', email: CUSTOMER, password: 'customer-password' },
  });
  assert.equal(res.status, 201);
  return res.body.token;
};
const profile = (token) => request('GET', '/api/auth/profile', { token });
const kitchen = (token) => request('GET', '/api/chef/orders', { token });
const deliveries = (token) => request('GET', '/api/rider/available', { token });
const findUser = (email) => User.findOne({ email });

beforeEach(async () => {
  mock.restoreAll();
  await reset();
  await User.create({ email: ADMIN, password: 'admin-password', role: 'admin' });
  adminToken = (await login(ADMIN, 'admin-password')).body.token;
});

describe('Customer accounts and existing workflows', () => {
  test('a customer can register, stay signed in and sign in again', async () => {
    const token = await registerCustomer();
    assert.equal((await profile(token)).body.role, 'customer');
    assert.equal((await login(CUSTOMER, 'customer-password')).status, 200);
  });

  test('registration refuses a request for a staff role', async () => {
    const res = await request('POST', '/api/auth/register', {
      body: { email: CUSTOMER, password: 'customer-password', role: 'chef' },
    });
    assert.equal(res.status, 403);
    assert.equal(await findUser(CUSTOMER), null);
  });

  test('a new customer is registered by emailed code', async () => {
    const res = await codeLogin(CUSTOMER);
    assert.equal(res.status, 200);
    assert.equal(res.body.role, 'customer');
    assert.equal((await profile(res.body.token)).status, 200);
  });

  test('an order goes from customer to kitchen to the rider list', async () => {
    const customer = await registerCustomer();
    const chef = await onboard(CHEF, 'Chef');
    const rider = await onboard('rider@example.test', 'Rider');
    const product = await Product.create({ name: 'Karahi', image: 'x', description: 'x', category: 'Main', price: 900 });
    const placed = await request('POST', '/api/orders', {
      token: customer,
      body: { orderItems: [{ product: product._id, qty: 2 }], shippingAddress: { phoneNumber: '0300', address: 'Street 1' } },
    });
    assert.equal(placed.status, 201);
    const id = placed.body._id;
    assert.equal((await kitchen(chef)).body.length, 1);
    assert.equal((await request('PUT', `/api/orders/${id}/start`, { token: chef })).status, 200);
    assert.equal((await request('PUT', `/api/orders/${id}/ready`, { token: chef })).status, 200);
    assert.equal((await deliveries(rider)).body.length, 1);
    const mine = await request('GET', '/api/orders/myorders', { token: customer });
    assert.equal(mine.body.orders[0].status, 'READY_FOR_DELIVERY');
  });

  test('a password reset works and ends earlier sessions', async () => {
    const token = await registerCustomer();
    await request('POST', '/api/auth/forgot-password', { body: { email: CUSTOMER } });
    const res = await request('POST', '/api/auth/reset-password', {
      body: { email: CUSTOMER, otp: latestCode(CUSTOMER), newPassword: 'changed-password' },
    });
    assert.equal(res.status, 200);
    assert.equal((await profile(token)).status, 401);
    assert.equal((await login(CUSTOMER, 'changed-password')).status, 200);
  });

  test('removing a waiter leaves their customer account working', async () => {
    const token = await registerCustomer();
    await addStaff(CUSTOMER, 'Waiter');
    assert.equal((await removeStaff(CUSTOMER)).status, 200);
    assert.equal((await profile(token)).status, 200);
  });
});

describe('Invitations', () => {
  test('an invited customer stays a normal customer until accepting', async () => {
    const token = await registerCustomer();
    await addStaff(CUSTOMER, 'Chef');
    assert.equal((await profile(token)).body.role, 'customer');
    assert.equal((await login(CUSTOMER, 'customer-password')).body.role, 'customer');
  });

  test('accepting keeps the account and replaces the password and tokens', async () => {
    const oldToken = await registerCustomer();
    const before = await findUser(CUSTOMER);
    await addStaff(CUSTOMER, 'Chef');
    const res = await acceptInvite(CUSTOMER, 'staff-password');
    assert.equal((await kitchen(res.body.token)).status, 200);
    assert.equal(String((await findUser(CUSTOMER))._id), String(before._id));
    assert.equal((await profile(oldToken)).status, 401);
    assert.equal((await login(CUSTOMER, 'customer-password')).status, 401);
  });

  test('removing an invited customer cancels the invitation, not the account', async () => {
    const token = await registerCustomer();
    await addStaff(CUSTOMER, 'Chef');
    const code = latestCode(CUSTOMER);
    await removeStaff(CUSTOMER);
    assert.notEqual((await acceptInvite(CUSTOMER, 'staff-password', code)).status, 200);
    assert.equal((await profile(token)).body.role, 'customer');
  });

  test('the role accepted is the one on the staff record at that moment', async () => {
    await addStaff(CHEF, 'Chef');
    await editStaff(CHEF, { role: 'Rider' });
    const { token } = (await acceptInvite(CHEF, 'staff-password')).body;
    assert.equal((await deliveries(token)).status, 200);
    assert.equal((await kitchen(token)).status, 401);
  });

  test('an Inactive invitee cannot accept', async () => {
    await addStaff(CHEF, 'Chef');
    await editStaff(CHEF, { status: 'Inactive' });
    assert.equal((await acceptInvite(CHEF, 'staff-password')).status, 401);
  });

  test('correcting the email moves the invitation to the new mailbox', async () => {
    await addStaff('typo@example.test', 'Chef');
    const oldCode = latestCode('typo@example.test');
    await editStaff('typo@example.test', { email: CHEF });
    assert.notEqual((await acceptInvite('typo@example.test', 'staff-password', oldCode)).status, 200);
    assert.equal((await acceptInvite(CHEF, 'staff-password')).status, 200);
  });

  test('changing the email of working staff requires the new mailbox to accept', async () => {
    const token = await onboard(CHEF, 'Chef');
    await editStaff(CHEF, { email: 'new@example.test' });
    assert.equal((await kitchen(token)).status, 401);
    assert.equal((await login('new@example.test', 'staff-password')).status, 401);
    assert.equal((await acceptInvite('new@example.test', 'second-password')).status, 200);
  });

  test('an invalid staff role changes nothing', async () => {
    await registerCustomer();
    assert.equal((await addStaff(CUSTOMER, 'chef')).status, 400);
    assert.equal((await findUser(CUSTOMER)).staffInvitePending, false);
  });

  test('the admin is told when the invitation email fails', async () => {
    mail.working = false;
    const res = await addStaff(CHEF, 'Chef');
    assert.equal(res.status, 201);
    assert.match(res.body.message, /could not be sent/);
  });

  test('the user role endpoint cannot turn a customer into staff', async () => {
    await registerCustomer();
    const { _id } = await findUser(CUSTOMER);
    const res = await request('PUT', `/api/admin/users/${_id}/role`, { token: adminToken, body: { role: 'admin' } });
    assert.equal(res.status, 400);
    assert.equal((await findUser(CUSTOMER)).role, 'customer');
  });
});

describe('Re-adding removed staff', () => {
  test('a new acceptance restores access and keeps the old staff record', async () => {
    await onboard(CHEF, 'Chef');
    const record = await Staff.findOne({ email: CHEF });
    await request('POST', `/api/staff/${record._id}/attendance`, {
      token: adminToken, body: { date: '2026-12-01', status: 'Present' },
    });
    await removeStaff(CHEF);
    const res = await addStaff(CHEF, 'Chef');
    assert.equal(res.status, 201);
    assert.equal(res.body.staff._id, String(record._id));
    assert.equal(res.body.staff.attendance.length, 1);
    assert.equal((await acceptInvite(CHEF, 'second-password')).status, 200);
    assert.equal((await login(CHEF, 'staff-password')).status, 401);
    assert.equal((await login(CHEF, 'second-password')).status, 200);
  });

  test('a database failure part-way leaves the person without access', async () => {
    const token = await onboard(CHEF, 'Chef');
    await removeStaff(CHEF);
    mock.method(Staff, 'updateOne', async () => { throw new Error('connection lost'); });
    assert.equal((await addStaff(CHEF, 'Chef')).status, 500);
    assert.equal((await login(CHEF, 'staff-password')).status, 401);
    assert.equal((await kitchen(token)).status, 401);
  });

  test('a removed admin re-added as Waiter does not regain admin access', async () => {
    await User.create({ email: 'second@example.test', password: 'second-password', role: 'admin' });
    // Older removals left the admin login switched on.
    await Staff.create({ name: 'S', email: 'second@example.test', phone: '0', role: 'Admin', isDeleted: true });
    assert.equal((await addStaff('second@example.test', 'Waiter')).status, 201);
    assert.equal((await login('second@example.test', 'second-password')).status, 401);
  });

  test('adding someone who is already staff is refused and changes nothing', async () => {
    const token = await onboard(CHEF, 'Chef');
    assert.equal((await addStaff(CHEF, 'Admin')).status, 400);
    assert.equal((await kitchen(token)).status, 200);
  });
});

describe('Status and sign-in method', () => {
  const methods = { password: () => login(CHEF, 'staff-password'), 'emailed code': () => codeLogin(CHEF) };
  for (const [name, signIn] of Object.entries(methods)) {
    test(`removed staff cannot sign in by ${name}`, async () => {
      await onboard(CHEF, 'Chef');
      await removeStaff(CHEF);
      assert.equal((await signIn()).status, 401);
    });

    test(`On Leave staff can sign in by ${name} but not work`, async () => {
      await onboard(CHEF, 'Chef');
      await editStaff(CHEF, { status: 'On Leave' });
      const res = await signIn();
      assert.equal(res.status, 200);
      assert.equal((await profile(res.body.token)).status, 200);
      assert.equal((await kitchen(res.body.token)).status, 403);
    });

    test(`staff already marked Inactive before this fix cannot sign in by ${name}`, async () => {
      await User.create({ email: CHEF, password: 'staff-password', role: 'chef' });
      await Staff.create({ name: 'C', email: CHEF, phone: '0', role: 'Chef', status: 'Inactive' });
      assert.equal((await signIn()).status, 401);
    });
  }
});

describe('On Leave', () => {
  const onLeave = async (email, role) => {
    const token = await onboard(email, role);
    assert.equal((await editStaff(email, { status: 'On Leave' })).status, 200);
    return token;
  };
  const send = (method, url, path, token) => request(
    method.toUpperCase(), url + (path === '/' ? '' : path.replace(/:\w+/g, 'any-id')), { token },
  );

  for (const [role, url] of [['Chef', '/api/chef'], ['Rider', '/api/rider']]) {
    test(`a ${role} on leave is refused on every ${url} route`, async () => {
      const token = await onLeave(CHEF, role);
      const routes = mounts[url].layers.filter((layer) => layer.method);
      assert.ok(routes.length > 5);
      for (const { method, path } of routes) {
        assert.equal((await send(method, url, path, token)).status, 403, `${method} ${url}${path}`);
      }
    });
  }

  test('a chef on leave cannot use order actions or read customer orders', async () => {
    const token = await onLeave(CHEF, 'Chef');
    const order = await Order.create({
      user: '64b000000000000000000001', shippingAddress: { phoneNumber: '1', address: 'a' }, paymentMethod: 'cod', orderNumber: 'DX-1', totalPrice: 5,
    });
    for (const action of ['start', 'ready', 'dispatch']) {
      assert.equal((await request('PUT', `/api/orders/${order._id}/${action}`, { token })).status, 403);
    }
    assert.equal((await request('GET', `/api/orders/${order._id}`, { token })).status, 404);
  });

  test('an admin on leave is refused on every operational admin route', async () => {
    const token = await onLeave('second@example.test', 'Admin');
    let checked = 0;
    for (const [url, { layers }] of Object.entries(mounts)) {
      let routerGuarded = false;
      for (const { method, path, handlers } of layers) {
        if (!method) { routerGuarded ||= handlers.includes(onlyAdmin); continue; }
        if (!routerGuarded && !handlers.includes(onlyAdmin)) continue;
        assert.equal((await send(method, url, path, token)).status, 403, `${method} ${url}${path}`);
        checked += 1;
      }
    }
    assert.ok(checked >= 30, `only ${checked} operational routes found`);
  });

  test('an admin on leave can still manage accounts', async () => {
    const token = await onLeave('second@example.test', 'Admin');
    await onboard(CHEF, 'Chef');
    assert.equal((await request('GET', '/api/staff', { token })).status, 200);
    assert.equal((await request('GET', '/api/admin/users', { token })).status, 200);
    assert.equal((await editStaff(CHEF, { status: 'Inactive' }, token)).status, 200);
    assert.equal((await removeStaff(CHEF, token)).status, 200);
  });

  test('an admin on leave cannot act on a customer meal plan', async () => {
    const Subscription = require('../models/Subscription');
    const plan = await Subscription.create({ user: '64b000000000000000000001', duration: '1 Week', status: 'ACTIVE' });
    const token = await onLeave('second@example.test', 'Admin');
    for (const action of ['pause', 'resume', 'cancel']) {
      assert.equal((await request('PUT', `/api/subscriptions/${plan._id}/${action}`, { token })).status, 404);
    }
  });

  test('returning to Active restores work without a new sign-in', async () => {
    const token = await onLeave(CHEF, 'Chef');
    await editStaff(CHEF, { status: 'Active' });
    assert.equal((await kitchen(token)).status, 200);
  });
});

describe('Tokens after a change', () => {
  test('a token from before Inactive stays dead after reactivation', async () => {
    const token = await onboard(CHEF, 'Chef');
    await editStaff(CHEF, { status: 'Inactive' });
    await editStaff(CHEF, { status: 'Active' });
    assert.equal((await kitchen(token)).status, 401);
    assert.equal((await login(CHEF, 'staff-password')).status, 200);
  });

  test('a token stops working when the role changes on the user endpoint', async () => {
    const token = await onboard(CHEF, 'Chef');
    const { _id } = await findUser(CHEF);
    await request('PUT', `/api/admin/users/${_id}/role`, { token: adminToken, body: { role: 'rider' } });
    assert.equal((await profile(token)).status, 401);
    assert.equal((await Staff.findOne({ email: CHEF })).role, 'Rider');
  });

  test('moving a chef to Waiter ends staff access', async () => {
    const token = await onboard(CHEF, 'Chef');
    await editStaff(CHEF, { role: 'Waiter' });
    assert.equal((await kitchen(token)).status, 401);
    const again = await login(CHEF, 'staff-password');
    assert.equal((await kitchen(again.body.token)).status, 401);
  });

  test('tokens issued before this fix work until the next change', async () => {
    await onboard(CHEF, 'Chef');
    const user = await findUser(CHEF);
    user.tokenVersion = undefined; // as stored before the field existed
    await user.save();
    const oldToken = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
    assert.equal((await kitchen(oldToken)).status, 200);
    await editStaff(CHEF, { status: 'Inactive' });
    await editStaff(CHEF, { status: 'Active' });
    assert.equal((await kitchen(oldToken)).status, 401);
  });

  test('ordinary edits do not sign staff out', async () => {
    const token = await onboard(CHEF, 'Chef');
    await editStaff(CHEF, { name: 'New Name', email: CHEF, role: 'Chef', status: 'Active' });
    assert.equal((await kitchen(token)).status, 200);
    assert.ok(!disconnected.includes(String((await findUser(CHEF))._id)));
  });
});

describe('Last active administrator', () => {
  const stillAdmin = async () => assert.equal((await request('GET', '/api/admin/users', { token: adminToken })).status, 200);
  const linkAdmin = async () => {
    const res = await addStaff(ADMIN, 'Admin');
    assert.equal(res.status, 201);
    assert.equal(res.body.requiresOnboarding, false);
  };

  test('cannot be removed', async () => {
    await linkAdmin();
    assert.equal((await removeStaff(ADMIN)).status, 400);
    assert.ok(await Staff.findOne({ email: ADMIN }));
    await stillAdmin();
  });

  for (const [what, body] of [
    ['deactivated', { status: 'Inactive' }], ['given another role', { role: 'Chef' }], ['moved to an unproven email', { email: 'x@example.test' }],
  ]) {
    test(`cannot be ${what}`, async () => {
      await linkAdmin();
      assert.equal((await editStaff(ADMIN, body)).status, 400);
      const record = await Staff.findOne({ email: ADMIN });
      assert.deepEqual([record.status, record.role], ['Active', 'Admin']);
      await stillAdmin();
    });
  }

  test('cannot be added to staff as Inactive', async () => {
    assert.equal((await addStaff(ADMIN, 'Admin', { status: 'Inactive' })).status, 400);
    await stillAdmin();
  });

  test('cannot delete their own account, even if an Inactive admin exists', async () => {
    await onboard('second@example.test', 'Admin');
    await editStaff('second@example.test', { status: 'Inactive' });
    assert.equal((await request('DELETE', '/api/auth/delete', { token: adminToken })).status, 400);
    await stillAdmin();
  });

  test('another admin can be removed, which ends their access', async () => {
    const token = await onboard('second@example.test', 'Admin');
    assert.equal((await removeStaff('second@example.test')).status, 200);
    assert.equal((await request('GET', '/api/admin/users', { token })).status, 401);
    await stillAdmin();
  });
});

// real-mongo.test.js covers these with real Socket.IO connections.
describe('Live connections', { skip: Boolean(process.env.TEST_MONGO_URI) }, () => {
  const io = realSockets.init({});
  const connect = async (token) => {
    const socket = { handshake: { auth: { token } }, data: {} };
    const error = await new Promise((resolve) => { io.authenticate(socket, resolve); });
    return { error, user: socket.data.user };
  };

  test('a chef connects with their role; on leave without it', async () => {
    const token = await onboard(CHEF, 'Chef');
    assert.equal((await connect(token)).user.role, 'chef');
    await editStaff(CHEF, { status: 'On Leave' });
    const { error, user } = await connect(token);
    assert.equal(error, undefined);
    assert.equal(user.role, null);
  });

  test('a revoked token cannot connect', async () => {
    const token = await onboard(CHEF, 'Chef');
    await editStaff(CHEF, { role: 'Rider' });
    assert.ok((await connect(token)).error);
  });

  for (const [what, change] of [
    ['Inactive', () => editStaff(CHEF, { status: 'Inactive' })],
    ['On Leave', () => editStaff(CHEF, { status: 'On Leave' })],
    ['a new role', () => editStaff(CHEF, { role: 'Rider' })],
    ['removal', () => removeStaff(CHEF)],
  ]) {
    test(`${what} drops an open connection`, async () => {
      await onboard(CHEF, 'Chef');
      const { _id } = await findUser(CHEF);
      await change();
      assert.ok(disconnected.includes(_id));
    });
  }

  test('disconnectUser targets only that user\'s room', () => {
    disconnected.length = 0;
    realSockets.disconnectUser('user-1');
    assert.deepEqual(disconnected, ['user-1']);
  });
});

describe('Requests already under way', () => {
  const { changeStaffAccess } = require('../services/accountAccess');
  for (const [what, change] of [
    ['removed', (user) => { user.isActive = false; }],
    ['signed out', (user) => { user.tokenVersion = 1; }],
    ['made a customer', (user) => { user.role = 'customer'; }],
  ]) {
    test(`an admin ${what} while their request waits cannot finish it`, async () => {
      await User.create({ email: 'late@example.test', password: 'late-password', role: 'admin' });
      const actor = await User.findOne({ email: 'late@example.test' }); // as loaded by protect
      const user = await User.findOne({ email: 'late@example.test' });
      change(user);
      await user.save();
      let ran = false;
      await assert.rejects(changeStaffAccess(async () => { ran = true; }, actor), { status: 401 });
      assert.equal(ran, false);
    });
  }
});
