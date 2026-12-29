// Phase 9A: what keeps accounts and sessions safe.
if (!process.env.TEST_MONGO_URI) {
  require('node:test').test('security tests', { skip: 'TEST_MONGO_URI is not set' }, () => {});
  return;
}
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { open, as, request, login, latestCode, mongoose, User, socket, ok, status } = require('./helpers/restaurant');
const twoStep = require('../services/twoStep');

const raw = (name) => mongoose.connection.collection(name);
let place;
beforeEach(async () => { place = await open(); delete process.env.OWNER_TWO_STEP; });

describe('Passwords', () => {
  const customer = (password) => status(request('POST', '/api/auth/register', { body: { email: 'new@example.test', password } }));
  test('short, common and self-naming passwords are refused; an old one keeps working', async () => {
    for (const bad of ['short-1', 'password123', 'P@ssw0rd!', '1234567890', 'aaaaaaaaaaaa', 'Dinexis2026', 'new12345678', { $ne: 1 }]) assert.equal(await customer(bad), 400, JSON.stringify(bad));
    assert.equal(await customer('three green kites'), 201);
    await User.create({ email: 'old@example.test', password: 'abc123' });
    assert.equal((await login('old@example.test', 'abc123')).status, 200);
  });
  test('staff need twelve characters, by every way of setting one', async () => {
    const change = (newPassword) => status(as(place.chef, 'POST', '/api/auth/change-password', { currentPassword: 'chef-password', newPassword }));
    assert.equal(await change('elevenchars'), 400);
    assert.equal(await status(as(place.chef, 'PUT', '/api/auth/profile', { currentPassword: 'chef-password', password: 'elevenchars' })), 400);
    await request('POST', '/api/auth/forgot-password', { body: { email: place.chef.email } });
    const reset = (newPassword) => status(request('POST', '/api/auth/reset-password', { body: { email: place.chef.email, otp: latestCode(place.chef.email), newPassword } }));
    assert.equal(await reset('elevenchars'), 400);
    assert.equal(await reset('a longer password'), 200, 'a refused password does not use up the code');
  });
});

describe('Signing in', () => {
  test('an unknown address, no password and a wrong password get the same answer', async () => {
    await User.create({ email: 'codes@example.test' }); // uses emailed codes only
    const answers = await Promise.all(['nobody@example.test', 'codes@example.test', place.chef.email].map((email) => login(email, 'wrong-password')));
    for (const answer of answers) assert.deepEqual(answer, answers[0]);
    assert.equal(answers[0].status, 401);
  });
  test('that an account is inactive is told only to someone who knows its password', async () => {
    await User.updateOne({ email: place.chef.email }, { isActive: false });
    assert.match((await login(place.chef.email, 'wrong-password')).body.message, /Invalid email or password/);
    assert.match((await login(place.chef.email, 'chef-password')).body.message, /inactive/);
  });
  test('emailed codes are not readable in the database', async () => {
    await request('POST', '/api/auth/send-otp', { body: { email: 'guest@example.test' } });
    await request('POST', '/api/auth/forgot-password', { body: { email: place.chef.email } });
    const kept = JSON.stringify([await raw('otps').find().toArray(), await raw('users').find().toArray()]);
    for (const email of ['guest@example.test', place.chef.email]) assert.ok(!kept.includes(latestCode(email)));
    assert.equal((await request('POST', '/api/auth/verify-otp', { body: { email: 'guest@example.test', otp: latestCode('guest@example.test') } })).status, 200);
  });
  test('an address registered by a stranger returns to whoever reads the mailbox', async () => {
    const { body: stranger } = await request('POST', '/api/auth/register', { body: { email: 'victim@example.test', password: 'three green kites' } });
    await request('POST', '/api/auth/send-otp', { body: { email: 'victim@example.test' } });
    const { body: owner } = await request('POST', '/api/auth/verify-otp', { body: { email: 'victim@example.test', otp: latestCode('victim@example.test') } });
    assert.equal(await status(request('GET', '/api/auth/profile', { token: owner.token })), 200);
    assert.equal(await status(request('GET', '/api/auth/profile', { token: stranger.token })), 401);
    assert.equal((await login('victim@example.test', 'three green kites')).status, 401);
  });
});

describe('Sessions', () => {
  const aged = (who, hours) => jwt.sign({ id: who.id, tv: 0, iat: Math.floor(Date.now() / 1000) - hours * 3600 }, process.env.JWT_SECRET, { expiresIn: '30d' });
  const me = (token) => status(request('GET', '/api/auth/profile', { token }));
  test('staff sign in again after a working day, customers after 30 days', async () => {
    assert.equal(await me(aged(place.chef, 15)), 200);
    assert.equal(await me(aged(place.chef, 17)), 401, 'also tokens issued before this rule');
    assert.equal(await me(aged(place.customer, 17)), 200);
    const { exp, iat } = jwt.decode(place.admin.token);
    assert.equal(exp - iat, 16 * 3600);
    assert.equal((await socket(aged(place.chef, 17))).ok, false);
  });
  test('an unsigned token and one signed in another way are refused', async () => {
    assert.equal(await me(jwt.sign({ id: place.admin.id }, '', { algorithm: 'none' })), 401);
    assert.equal(await me(jwt.sign({ id: place.admin.id, tv: 0 }, process.env.JWT_SECRET, { algorithm: 'HS512' })), 401);
  });
});

describe('Two-step sign-in', () => {
  const PASSWORD = 'admin-password';
  const enter = (code) => request('POST', '/api/auth/login', { body: { email: place.admin.email, password: PASSWORD, code } });
  const turnOn = async () => {
    const { secret, qr } = await ok(as(place.admin, 'POST', '/api/auth/two-step/start', { password: PASSWORD }));
    assert.match(qr, /^data:image\/png/);
    // The step before, so that the present one is still free for signing in.
    const done = await ok(as(place.admin, 'POST', '/api/auth/two-step/confirm', { code: twoStep.codeAt(secret, twoStep.stepNow() - 1) }));
    return { secret, ...done };
  };
  const now = (secret) => twoStep.codeAt(secret, twoStep.stepNow());

  test('the codes are those of the standard (RFC 6238)', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [20000000000, '353130']]) assert.equal(twoStep.codeAt(secret, Math.floor(seconds / 30)), code);
  });
  test('after it is on, the password alone does not sign in, and a code works once', async () => {
    const { secret, token } = await turnOn();
    assert.equal(await status(as(place.admin, 'GET', '/api/auth/profile')), 401, 'earlier sessions end');
    assert.equal(await status(request('GET', '/api/auth/profile', { token })), 200);
    const asked = await enter();
    assert.deepEqual([asked.status, asked.body.reason, asked.body.token], [401, 'two_step', undefined]);
    assert.equal((await enter('000000')).status, 401);
    const code = now(secret);
    const both = await Promise.all([enter(code), enter(code)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 401], 'the same code twice at once');
  });
  test('a recovery code works once', async () => {
    const { recoveryCodes } = await turnOn();
    assert.equal(recoveryCodes.length, 8);
    assert.equal((await enter(recoveryCodes[0].toLowerCase())).status, 200);
    assert.equal((await enter(recoveryCodes[0])).status, 401);
  });
  test('an emailed code does not go around it', async () => {
    await turnOn();
    await request('POST', '/api/auth/send-otp', { body: { email: place.admin.email } });
    const res = await request('POST', '/api/auth/verify-otp', { body: { email: place.admin.email, otp: latestCode(place.admin.email) } });
    assert.deepEqual([res.status, res.body.token], [403, undefined]);
  });
  test('the secret is locked in the database and never sent to anyone', async () => {
    const { secret, token, recoveryCodes } = await turnOn();
    assert.doesNotMatch(JSON.stringify(await raw('users').find().toArray()), new RegExp(`${secret}|${recoveryCodes[0]}`));
    for (const url of ['/api/auth/profile', '/api/users', '/api/auth/two-step', '/api/staff']) {
      assert.doesNotMatch(JSON.stringify((await request('GET', url, { token })).body), /"twoStep":|recovery":|pending|v1\./, url);
    }
  });
  test('turning it on or off needs the password; off also needs a code', async () => {
    assert.equal(await status(as(place.admin, 'POST', '/api/auth/two-step/start', { password: 'wrong' })), 403);
    const { secret, token } = await turnOn();
    const stop = (body) => status(request('POST', '/api/auth/two-step/stop', { token, body }));
    assert.equal(await stop({ password: PASSWORD, code: '000000' }), 400);
    assert.equal(await stop({ password: 'wrong', code: now(secret) }), 403);
    assert.equal(await stop({ password: PASSWORD, code: now(secret) }), 200);
    assert.equal((await enter()).status, 200);
    assert.deepEqual((await raw('auditlogs').find({ action: /two-step/ }).toArray()).map((r) => r.action).sort().reverse(), ['account.two-step-on', 'account.two-step-off']);
  });
  test('whoever runs the server can reset it, which is recorded', async () => {
    const { token } = await turnOn();
    const { reset } = require('../scripts/resetTwoStep');
    assert.equal(await reset(place.chef.email), false);
    assert.equal(await reset(place.admin.email), true);
    assert.equal(await status(request('GET', '/api/auth/profile', { token })), 401);
    assert.equal((await enter()).status, 200);
    assert.equal(await raw('auditlogs').countDocuments({ action: 'account.two-step-reset' }), 1);
  });
  test('where it is required, an owner without it can only set it up', async () => {
    process.env.OWNER_TWO_STEP = 'required';
    const refused = await as(place.admin, 'GET', '/api/staff');
    assert.deepEqual([refused.status, refused.body.reason], [403, 'two_step_needed']);
    assert.equal((await socket(place.admin.token)).ok, false);
    assert.equal(await status(as(place.chef, 'GET', '/api/chef/orders')), 200);
    const { token } = await turnOn();
    assert.equal(await status(request('GET', '/api/staff', { token })), 200);
  });
});
