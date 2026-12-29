// Checks that only a real MongoDB can answer: indexes, expiry, old documents,
// simultaneous requests and live connections. Skipped unless TEST_MONGO_URI
// names a disposable replica set on this computer:
//   TEST_MONGO_URI=mongodb://127.0.0.1:27117 node --test server/tests/real-mongo.test.js
// (setting it also runs the other test files against that database)
if (!process.env.TEST_MONGO_URI) {
  require('node:test').test('real MongoDB tests', { skip: 'TEST_MONGO_URI is not set' }, () => {});
  return;
}
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { User, Staff, OTP, request, login, latestCode, reset, socket, mongoose, blocked, outbox } = require('./helpers/testApp');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const Order = require('../models/Order');
const { hashCode } = require('../services/codes');
const ADMIN = 'admin@example.test';
const CHEF = 'chef@example.test';
const CUST = 'cust@example.test';
let admin;
const add = (email, role, token = admin, extra = {}) => request('POST', '/api/staff', { token, body: { name: 'Test Person', email, phone: '0', role, ...extra } });
const accept = (email, password, otp = latestCode(email)) => request('POST', '/api/auth/staff/setup-password', { body: { email, otp, password } });
const url = async (email) => `/api/staff/${(await Staff.findOne({ email }))._id}`;
const edit = async (email, body, token = admin) => request('PUT', await url(email), { token, body });
const remove = async (email, token = admin) => request('DELETE', await url(email), { token });
const onboard = async (email, role) => { assert.equal((await add(email, role)).status, 201);
const r = await accept(email, 'staff-password'); assert.equal(r.status, 200); return r.body.token; };
const kitchen = async (token) => (await request('GET', '/api/chef/orders', { token })).status;
const raw = (name) => mongoose.connection.collection(name);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50); } return false; };
beforeEach(async () => { await reset(); await User.create({ email: ADMIN, password: 'admin-password', role: 'admin' }); admin = (await login(ADMIN, 'admin-password')).body.token; });

describe('Constraints', () => {
  test('MongoDB refuses duplicate user and staff emails', async () => {
    await raw('users').insertOne({ email: 'a@example.test' });
    await assert.rejects(raw('users').insertOne({ email: 'a@example.test' }), { code: 11000 });
    await raw('staffs').insertOne({ email: 'a@example.test' });
    await assert.rejects(raw('staffs').insertOne({ email: 'a@example.test' }), { code: 11000 });
  });
  test('accounts without a phone number do not collide', async () => {
    await User.create({ email: 'a@example.test' }); await User.create({ email: 'b@example.test' });
  });
  test('MongoDB deletes emailed codes after five minutes, not before', async () => {
    const now = Date.now();
    await raw('otps').insertMany([{ email: 'old@example.test', otp: '1', createdAt: new Date(now - 301000) }, { email: 'new@example.test', otp: '1', createdAt: new Date(now - 200000) }]);
    assert.ok(await until(async () => !(await raw('otps').findOne({ email: 'old@example.test' })), 15000));
    assert.ok(await raw('otps').findOne({ email: 'new@example.test' }));
  });
  test('passwords are stored hashed, and a removed employee re-added has none', async () => {
    await onboard(CHEF, 'Chef');
    assert.match((await raw('users').findOne({ email: CHEF })).password, /^\$2[aby]\$10\$/);
    await remove(CHEF); await add(CHEF, 'Chef');
    const u = await raw('users').findOne({ email: CHEF });
    assert.equal('password' in u, false); assert.equal(u.isActive, false);
  });
  test('invalid values are refused when restoring a removed record', async () => {
    await onboard(CHEF, 'Chef'); await remove(CHEF);
    assert.equal((await add(CHEF, 'Chef', admin, { status: 'Nonsense' })).status, 400);
    assert.equal((await add(CHEF, 'Chef', admin, { shifts: [{ day: 'Noday' }] })).status, 400);
    assert.equal((await raw('staffs').findOne({ email: CHEF })).isDeleted, true);
  });
});

describe('Accounts created before Phase 0', () => {
  const legacy = async (role, email, staff) => {
    const { insertedId } = await raw('users').insertOne({ email, role, firstName: 'Old', password: await bcrypt.hash('old-password', 10), isActive: true, isOnboarded: true });
    if (staff) await raw('staffs').insertOne({ name: 'Old', email, phone: '0', ...staff });
    return { id: insertedId, token: jwt.sign({ id: insertedId }, process.env.JWT_SECRET) };
  };
  test('customer: old session, password and emailed code all work', async () => {
    const { token } = await legacy('customer', CUST);
    assert.equal((await request('GET', '/api/auth/profile', { token })).status, 200);
    assert.equal((await login(CUST, 'old-password')).status, 200);
    await request('POST', '/api/auth/send-otp', { body: { email: CUST } });
    assert.equal((await request('POST', '/api/auth/verify-otp', { body: { email: CUST, otp: latestCode(CUST) } })).status, 200);
    assert.equal(await User.countDocuments({ email: CUST }), 1);
  });
  test('chef: old session works, and stops for good after deactivation', async () => {
    const { token } = await legacy('chef', CHEF, { role: 'Chef', status: 'Active' });
    assert.equal(await kitchen(token), 200);
    await edit(CHEF, { status: 'Inactive' }); assert.equal(await kitchen(token), 401);
    await edit(CHEF, { status: 'Active' }); assert.equal(await kitchen(token), 401);
    assert.equal((await login(CHEF, 'old-password')).status, 200);
  });
  test('admin without a staff record still signs in', async () => {
    const { token } = await legacy('admin', 'old@example.test');
    assert.equal((await request('GET', '/api/admin/users', { token })).status, 200);
  });
  test('a legacy user with missing active flags still signs in', async () => {
    await raw('users').insertOne({ email: CUST, role: 'customer', password: await bcrypt.hash('old-password', 10) });
    assert.equal((await login(CUST, 'old-password')).status, 200);
  });
  test('a pending invitation sent before the update can be accepted', async () => {
    await raw('users').insertOne({ email: CHEF, role: 'chef', isActive: false, isOnboarded: false });
    await raw('staffs').insertOne({ name: 'P', email: CHEF, phone: '0', role: 'Chef', status: 'Active' });
    await OTP.create({ email: CHEF, otp: hashCode(CHEF, '123456') });
    assert.equal(await kitchen((await accept(CHEF, 'staff-password', '123456')).body.token), 200);
  });
  test('a user stored with capital letters is still matched to a removed staff record', async () => {
    const { token } = await legacy('chef', 'Chef@Example.test');
    await raw('staffs').insertOne({ name: 'C', email: CHEF, phone: '0', role: 'Chef', status: 'Active', isDeleted: true });
    assert.equal(await kitchen(token), 401);
  });
});

test('a customer keeps account, order and balance through invite, work and removal', async () => {
  await request('POST', '/api/auth/register', { body: { firstName: 'C', email: CUST, password: 'customer-password' } });
  const u = await User.findOne({ email: CUST }); u.walletBalance = 500; await u.save();
  const o = await Order.create({ user: u._id, shippingAddress: { phoneNumber: '1', address: 'a' }, paymentMethod: 'cod', orderNumber: 'DX-1', totalPrice: 5 });
  await add(CUST, 'Chef'); await accept(CUST, 'staff-password'); await remove(CUST);
  const after = await raw('users').findOne({ email: CUST });
  assert.equal(String(after._id), String(u._id)); assert.equal(after.walletBalance, 500);
  assert.equal(String((await raw('orders').findOne({ _id: o._id })).user), String(u._id));
});

describe('Simultaneous requests', () => {
  test('adding the same new person five times at once creates one of each', async () => {
    const s = (await Promise.all([1, 2, 3, 4, 5].map(() => add(CHEF, 'Chef')))).map((r) => r.status);
    assert.equal(s.filter((x) => x === 201).length, 1, s.join()); assert.ok(s.every((x) => x === 201 || x === 400), s.join());
    assert.equal(await User.countDocuments({ email: CHEF }), 1); assert.equal(await raw('staffs').countDocuments({ email: CHEF }), 1);
    assert.equal((await accept(CHEF, 'staff-password')).status, 200, 'the invited person can still accept');
  });
  test('restoring the same removed person five times at once succeeds once', async () => {
    const token = await onboard(CHEF, 'Chef'); await remove(CHEF);
    const s = (await Promise.all([1, 2, 3, 4, 5].map(() => add(CHEF, 'Chef')))).map((r) => r.status);
    assert.equal(s.filter((x) => x === 201).length, 1, s.join()); assert.ok(s.every((x) => x === 201 || x === 400), s.join());
    assert.equal(await kitchen(token), 401); assert.equal((await login(CHEF, 'staff-password')).status, 401);
    assert.equal((await accept(CHEF, 'second-password')).status, 200, 'the invited person can still accept');
  });
  test('one invitation code used several times at once is accepted once', async () => {
    for (let i = 0; i < 3; i++) {
      const email = `i${i}@example.test`; await add(email, 'Chef');
const code = latestCode(email);
      const words = ['password-one', 'password-two', 'password-three', 'password-four'];
      const r = await Promise.all(words.map((w) => accept(email, w, code)));
      assert.deepEqual(r.map((x) => x.status).sort(), [200, 401, 401, 401]);
      const winner = r.findIndex((x) => x.status === 200);
      assert.equal(await kitchen(r[winner].body.token), 200, 'the accepted session works');
      const logins = await Promise.all(words.map((w) => login(email, w)));
      assert.deepEqual(logins.map((x) => x.status === 200), words.map((_, n) => n === winner));
    }
  });
  test('an existing customer accepting twice at once is accepted once', async () => {
    await request('POST', '/api/auth/register', { body: { firstName: 'C', email: CUST, password: 'customer-password' } });
    await add(CUST, 'Chef');
const code = latestCode(CUST);
    const r = await Promise.all([accept(CUST, 'password-one', code), accept(CUST, 'password-two', code)]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 401]);
  });
  test('a password reset code used several times at once works once', async () => {
    await request('POST', '/api/auth/register', { body: { email: CUST, password: 'customer-password' } });
    await request('POST', '/api/auth/forgot-password', { body: { email: CUST } }); const otp = latestCode(CUST);
    const words = ['password-one', 'password-two', 'password-three', 'password-four'];
    const r = await Promise.all(words.map((newPassword) => request('POST', '/api/auth/reset-password', { body: { email: CUST, otp, newPassword } })));
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 400, 400, 400]);
    const winner = r.findIndex((x) => x.status === 200);
    assert.equal((await login(CUST, words[winner])).status, 200);
  });
  test('capital letters do not give extra code guesses', async () => {
    const guess = (email) => request('POST', '/api/auth/verify-otp', { body: { email, otp: '000000' } });
    for (const email of ['aa@example.test', 'Aa@example.test', 'aA@example.test', 'AA@example.test', 'aa@Example.test']) await guess(email);
    assert.equal((await guess('aa@eXample.test')).status, 429);
  });
  test('a customer login code used several times at once works once', async () => {
    await request('POST', '/api/auth/send-otp', { body: { email: CUST } });
const otp = latestCode(CUST);
    const r = await Promise.all([1, 2, 3, 4].map(() => request('POST', '/api/auth/verify-otp', { body: { email: CUST, otp } })));
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 401, 401, 401]);
    assert.equal(await User.countDocuments({ email: CUST }), 1);
  });
  test('wrong guesses sent at once are all counted', async () => {
    await request('POST', '/api/auth/send-otp', { body: { email: CUST } });
    await Promise.all([1, 2, 3, 4].map(() => request('POST', '/api/auth/verify-otp', { body: { email: CUST, otp: '000000' } })));
    assert.equal((await OTP.findOne({ email: CUST })).attempts, 4);
  });
  test('a failed acceptance keeps the code usable and changes nothing', async () => {
    await add(CHEF, 'Chef');
const code = latestCode(CHEF);
const save = User.prototype.save;
    User.prototype.save = async () => { throw new Error('connection lost'); };
    try { assert.equal((await accept(CHEF, 'staff-password', code)).status, 500); } finally { User.prototype.save = save; }
    assert.equal((await User.findOne({ email: CHEF })).isActive, false);
    assert.equal((await accept(CHEF, 'staff-password', code)).status, 200);
  });
  test('downgrading an invited admin while they accept never leaves an admin', async () => {
    for (let i = 0; i < 6; i++) {
      const email = `d${i}@example.test`; await add(email, 'Admin');
      await Promise.all([accept(email, 'staff-password'), edit(email, { role: 'Rider' })]);
      assert.notEqual((await User.findOne({ email })).role, 'admin');
    }
  });
  test('removal during acceptance never leaves working access', async () => {
    for (let i = 0; i < 8; i++) {
      const email = `r${i}@example.test`; await add(email, 'Chef');
      const [r] = await Promise.all([accept(email, 'staff-password'), remove(email)]);
      if (r.body.token) assert.equal(await kitchen(r.body.token), 401);
      assert.equal((await login(email, 'staff-password')).status, 401);
    }
  });
  test('a profile edit at the same moment does not undo a deactivation', async () => {
    const token = await onboard(CHEF, 'Chef');
    await Promise.all([edit(CHEF, { status: 'Inactive' }), ...[1, 2, 3].map((i) => request('PUT', '/api/auth/profile', { token, body: { firstName: `N${i}` } }))]);
    assert.equal(await kitchen(token), 401);
    await edit(CHEF, { status: 'Active' }); assert.equal(await kitchen(token), 401);
  });
});

describe('Someone can always administer', () => {
  const emails = (n) => ['a', 'b', 'c'].slice(0, n).map((x) => `${x}@example.test`);
  const admins = async (n) => {
    await reset();
const list = [];
    for (const email of emails(n)) {
      const u = await User.create({ email, password: 'admin-password', role: 'admin' });
      const s = await Staff.create({ name: 'A', email, phone: '0', role: 'Admin' });
      list.push({ id: u._id, staff: `/api/staff/${s._id}`, token: (await login(email, 'admin-password')).body.token });
    }
    return list;
  };
  // Counted the way the application decides, by asking it with real logins.
  const working = async (n) => {
    const r = await Promise.all(emails(n).map((e) => login(e, 'admin-password')));
    return r.filter((x) => x.status === 200 && x.body.role === 'admin').length;
  };
  const ways = {
    'removing each other': (by, on) => request('DELETE', on.staff, { token: by.token }),
    'setting each other Inactive': (by, on) => request('PUT', on.staff, { token: by.token, body: { status: 'Inactive' } }),
    'changing each other to Chef': (by, on) => request('PUT', on.staff, { token: by.token, body: { role: 'Chef' } }),
    'changing each other\'s email': (by, on) => request('PUT', on.staff, { token: by.token, body: { email: `new${on.id}@example.test` } }),
    'demoting each other on the user endpoint': (by, on) => request('PUT', `/api/admin/users/${on.id}/role`, { token: by.token, body: { role: 'customer' } }),
    'each deleting their own account': (by) => request('DELETE', '/api/auth/delete', { token: by.token }),
  };
  for (const [what, act] of Object.entries(ways)) {
    test(`two admins ${what} at once leave exactly one`, async () => {
      for (let i = 0; i < 4; i++) {
        const [a, b] = await admins(2);
        const r = await Promise.all([act(a, b), act(b, a)]);
        assert.equal(await working(2), 1, `round ${i}: ${r.map((x) => x.status)}`);
        assert.equal(r.filter((x) => x.status === 200).length, 1);
      }
    });
  }
  test('different kinds of change at once still leave one', async () => {
    const kinds = Object.values(ways);
    for (let i = 0; i < kinds.length; i++) {
      const [a, b] = await admins(2);
      await Promise.all([kinds[i](a, b), kinds[(i + 1) % kinds.length](b, a)]);
      assert.ok(await working(2) >= 1, `round ${i}`);
    }
  });
  test('three admins removing each other in a circle leave one', async () => {
    for (let i = 0; i < 3; i++) {
      const [a, b, c] = await admins(3);
      await Promise.all([ways['removing each other'](a, b), ways['removing each other'](b, c), ways['removing each other'](c, a)]);
      assert.ok(await working(3) >= 1);
    }
  });
});

test('a failure while removing staff undoes the whole removal', async () => {
  const token = await onboard(CHEF, 'Chef');
const save = User.prototype.save;
  User.prototype.save = async () => { throw new Error('connection lost'); };
  try { assert.equal((await remove(CHEF)).status, 500); } finally { User.prototype.save = save; }
  assert.equal((await Staff.findOne({ email: CHEF })).isDeleted, false);
  assert.equal(await kitchen(token), 200);
});

describe('Real Socket.IO', () => {
  test('a valid chef connects, a bad or revoked token does not', async () => {
    const token = await onboard(CHEF, 'Chef');
    const c = await socket(token); assert.equal(c.ok, true); c.close();
    assert.equal((await socket('bad')).ok, false);
    await edit(CHEF, { role: 'Rider' }); assert.equal((await socket(token)).ok, false);
  });
  for (const [what, change] of [['Inactive', () => edit(CHEF, { status: 'Inactive' })], ['On Leave', () => edit(CHEF, { status: 'On Leave' })], ['removal', () => remove(CHEF)]]) {
    test(`${what} closes the live connection, and leaves others open`, async () => {
      const mine = await socket(await onboard(CHEF, 'Chef'));
const other = await socket(admin);
      await change(); assert.ok(await until(() => mine.closed, 3000)); assert.equal(other.closed, false); other.close();
    });
  }
  test('kitchen orders reach an on-duty chef but not one on leave', async () => {
    const duty = await socket(await onboard(CHEF, 'Chef'));
    const t2 = await onboard('two@example.test', 'Chef'); await edit('two@example.test', { status: 'On Leave' });
const leave = await socket(t2);
    assert.equal(leave.ok, true);
    require('../services/socketService').emitEvent('kitchen', 'NEW_ORDER', { x: 1 });
    assert.ok(await until(() => duty.events.includes('NEW_ORDER'), 3000)); await wait(100);
    assert.equal(leave.events.includes('NEW_ORDER'), false); duty.close(); leave.close();
  });
});

test('forged and expired tokens are refused', async () => {
  const { _id } = await User.findOne({ email: ADMIN });
  for (const t of [jwt.sign({ id: _id, tv: 0 }, 'wrong'), jwt.sign({ id: _id, tv: 0 }, process.env.JWT_SECRET, { expiresIn: -1 })]) assert.equal((await request('GET', '/api/admin/users', { token: t })).status, 401);
});
test('real rate limit stops the sixth code guess', async () => {
  await add(CHEF, 'Chef');
const s = []; for (let i = 0; i < 6; i++) s.push((await accept(CHEF, 'staff-password', '000000')).status);
  assert.equal(s[5], 429);
});
test('nothing tried to leave this computer', () => { assert.deepEqual(blocked, []); assert.ok(outbox); });
