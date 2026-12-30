// Phase 9A: what keeps the server itself safe: limits, settings, scripts and logs.
if (!process.env.TEST_MONGO_URI) {
  require('node:test').test('security tests', { skip: 'TEST_MONGO_URI is not set' }, () => {});
  return;
}
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { open, as, request, login, latestCode, mongoose, ok, status } = require('./helpers/restaurant');
const { problemsWith, checkAccounts } = require('../config/check');
const { clean } = require('../services/log');

const raw = (name) => mongoose.connection.collection(name);
const SERVER = path.join(__dirname, '..');
let place;
beforeEach(async () => { place = await open(); delete process.env.OWNER_TWO_STEP; });

describe('Limits', () => {
  const from = (address, email, password = 'wrong-password') => status(request('POST', '/api/auth/login', { body: { email, password }, headers: { 'x-forwarded-for': address } }));
  test('one address cannot guess one password for many people', async () => {
    const answers = await Promise.all(Array.from({ length: 110 }, (_, i) => from('10.9.0.1', `person${i}@example.test`)));
    assert.equal(answers.filter((s) => s === 401).length, 100);
    assert.equal(answers.filter((s) => s === 429).length, 10);
    assert.equal(await from('10.9.0.2', place.chef.email, 'chef-password'), 200, 'others are not affected');
  });
  test('many addresses cannot guess the password of one person', async () => {
    const answers = [];
    for (let i = 0; i < 6; i += 1) answers.push(...await Promise.all(Array.from({ length: 19 }, () => from(`10.9.1.${i}`, place.chef.email))));
    assert.equal(answers.filter((s) => s === 429).length, 14);
  });
  test('attempts are counted in the database, without the address or email', async () => {
    await from('10.9.2.1', place.chef.email);
    const rows = await raw('ratecounts').find().toArray();
    assert.ok(rows.length >= 3);
    assert.doesNotMatch(JSON.stringify(rows), /10\.9\.2\.1|example/);
  });
  test('a database failure after a sign-in does not end the server', async () => {
    const { collection } = mongoose.model('RateCount');
    const { updateOne } = collection;
    const lost = [];
    const note = (error) => lost.push(error);
    process.on('unhandledRejection', note);
    let asked = 0;
    collection.updateOne = async () => { asked += 1; throw new Error('connection lost'); };
    try {
      assert.equal((await login(place.chef.email, 'chef-password')).status, 200);
      await new Promise((r) => { setTimeout(r, 100); });
    } finally { collection.updateOne = updateOne; process.off('unhandledRejection', note); }
    assert.ok(asked > 0);
    assert.deepEqual(lost, []);
  });
  test('one device that asks too often does not stop the others at the same address', async () => {
    const at = { 'x-forwarded-for': '10.9.3.1' };
    const ask = (who) => status(request('GET', '/api/auth/two-step', { token: who.token, headers: at }));
    let last;
    for (let i = 0; i < 21; i += 1) last = await Promise.all(Array.from({ length: 50 }, () => ask(place.chef)));
    assert.ok(last.includes(429), 'the busy one is stopped');
    assert.equal(await ask(place.rider), 200);
    assert.equal(await status(request('GET', '/api/health', { headers: at })), 200);
  });
  test('an invented token does not escape the count of its address', async () => {
    const at = { 'x-forwarded-for': '10.9.4.1' };
    const ask = (i) => status(request('GET', '/api/health', { token: jwt.sign({ id: `x${i}` }, 'another-secret'), headers: at }));
    let last;
    for (let i = 0; i < 21; i += 1) last = await Promise.all(Array.from({ length: 50 }, (_, n) => ask(i * 50 + n)));
    assert.ok(last.includes(429));
  });
  test('large requests are for people who are signed in, and only where pictures go', async () => {
    const big = { firstName: 'Rida', avatar: `data:image/png;base64,${'A'.repeat(2e6)}` };
    assert.equal(await status(as(place.customer, 'PUT', '/api/auth/profile', big)), 200);
    assert.equal(await status(request('PUT', '/api/auth/profile', { body: big })), 413);
    assert.equal(await status(request('PUT', '/api/auth/profile', { body: big, token: 'made.up.token' })), 413);
    assert.equal(await status(as(place.customer, 'POST', '/api/orders', big)), 413);
  });
});

describe('The server', () => {
  test('ready says no while the database does not answer; alive stays yes', async () => {
    assert.deepEqual(await request('GET', '/api/ready'), { status: 200, body: { ready: true } });
    const { db } = mongoose.connection;
    const { command } = db;
    db.command = async () => { throw new Error('no primary'); };
    try { assert.equal(await status(request('GET', '/api/ready')), 503); assert.equal(await status(request('GET', '/api/health')), 200); } finally { db.command = command; }
  });
  test('answers forbid framing and scripts, and hide what the server runs on', async () => {
    const { port } = require('./helpers/realServer').address();
    const { headers } = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(headers.get('content-security-policy'), "default-src 'none';frame-ancestors 'none'");
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.ok(headers.get('strict-transport-security'));
    assert.equal(headers.get('x-powered-by'), null);
  });

  const good = { MONGO_URI: 'mongodb://db/x', JWT_SECRET: 'k3J9x!pQ7vR2mZ8wL5tN0bC4sD6fG1hY', CORS_ORIGINS: 'https://a.example', EMAIL_USER: 'a', EMAIL_PASS: 'b' };
  test('unsafe settings are named, without their values', () => {
    assert.deepEqual(problemsWith(good), []);
    const bad = { JWT_SECRET: 'secret-secret', CORS_ORIGINS: 'http://a.example/', ALLOW_UNVERIFIED_WALLET_TOPUP: 'true', OWNER_TWO_STEP: 'no' };
    const text = problemsWith(bad).join('\n');
    for (const name of ['MONGO_URI', 'JWT_SECRET', 'CORS_ORIGINS', 'EMAIL_USER', 'ALLOW_UNVERIFIED_WALLET_TOPUP', 'OWNER_TWO_STEP']) assert.match(text, new RegExp(name));
    assert.doesNotMatch(text, /secret-secret|a\.example/);
  });
  test('a live server does not start with them', () => {
    const run = spawnSync(process.execPath, ['server.js'], { cwd: SERVER, encoding: 'utf8', timeout: 20000, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production', PORT: '0', MONGO_URI: 'mongodb://127.0.0.1:1/x', JWT_SECRET: 'short', CORS_ORIGINS: '', EMAIL_USER: '', EMAIL_PASS: '', INTEGRATIONS_KEY: '', OWNER_TWO_STEP: '', ALLOW_UNVERIFIED_WALLET_TOPUP: '', ALLOW_UNVERIFIED_SUBSCRIPTION_ACTIVATION: '' } });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /JWT_SECRET is missing, short or too simple/);
    assert.doesNotMatch(run.stderr, /127\.0\.0\.1:1/);
  });
  test('nor with an account whose password is on the internet', async (t) => {
    const admin = await mongoose.model('User').create({ email: 'admin@dinexis.com', password: 'admin123', role: 'admin' });
    const mode = process.env.NODE_ENV; t.after(() => { process.env.NODE_ENV = mode; });
    process.env.NODE_ENV = 'production';
    await assert.rejects(checkAccounts(), (error) => /admin@dinexis\.com/.test(error.message) && !/admin123/.test(error.message));
    admin.password = 'a-new-long-password';
    await admin.save();
    await checkAccounts();
  });
  test('scripts that seed or repair refuse a database elsewhere', () => {
    for (const file of ['seed_rider.js', 'seed_staff.js', 'seed_orders.js', 'seedTags.js', 'scripts/seedUsers.js', 'scripts/seedBaseline.js', 'scripts/cleanupDB.js', 'scripts/fixCorruptedUsers.js']) {
      const run = spawnSync(process.execPath, [file], { cwd: SERVER, encoding: 'utf8', timeout: 20000, env: { ...process.env, MONGO_URI: 'mongodb://db.example.test/live' } });
      assert.match(run.stderr, /Refused: this script only runs/, file);
      assert.equal(run.status, 1, file);
    }
  });
});

describe('Logs', () => {
  test('personal details and secrets are removed', () => {
    const text = clean('E11000 dup key { email: "ali.khan@mail.example" } 0300-1234567 +923001234567 mongodb+srv://u:p@h/x Bearer abc.def password=hunter2 {"token":"abc"} sk_test_abcdefgh1234');
    assert.doesNotMatch(text, /ali|khan|1234567|u:p|abc|hunter2/);
    assert.equal(clean('Order DX-20261228-0042 for 1250 at 2026-12-28T10:00:00.000Z'), 'Order DX-20261228-0042 for 1250 at 2026-12-28T10:00:00.000Z');
  });
  test('signing in, wrong or right, writes no email, code or password', async () => {
    const lines = [];
    const kept = { ...console };
    for (const name of ['log', 'warn', 'error', 'info']) console[name] = (...args) => lines.push(require('node:util').format(...args));
    try {
      await login(place.chef.email, 'chef-password'); await login(place.chef.email, 'wrong-password'); await login('nobody@example.test', 'wrong-password');
      await request('POST', '/api/auth/register', { body: { email: 'fresh@example.test', password: 'three green kites' } });
      await request('POST', '/api/auth/send-otp', { body: { email: 'guest@example.test' } });
      await request('POST', '/api/auth/verify-otp', { body: { email: 'guest@example.test', otp: latestCode('guest@example.test') } });
      await request('GET', '/api/auth/profile', { token: 'bad' });
    } finally { Object.assign(console, kept); }
    assert.doesNotMatch(lines.join('\n'), new RegExp(`example\\.test|kites|(chef|wrong)-password|${latestCode('guest@example.test')}`));
  });
});

describe('The copy that only answers reports', () => {
  test('answers reports, changes nothing and starts no jobs', async () => {
    const file = require.resolve('../server');
    const kept = require.cache[file];
    const subscriptions = require('../services/SubscriptionService');
    const { initSubscriptionScheduler } = subscriptions;
    let jobs = 0;
    subscriptions.initSubscriptionScheduler = () => { jobs += 1; };
    const load = () => { delete require.cache[file]; return require(file); };
    process.env.REPORTS_ONLY = 'yes';
    let listening;
    try {
      const loaded = load();
      assert.equal(jobs, 0);
      listening = (loaded.app || loaded).listen(0, '127.0.0.1');
      await new Promise((r) => { listening.once('listening', r); });
      const ask = (method, url) => fetch(`http://127.0.0.1:${listening.address().port}${url}`, { method, headers: { authorization: `Bearer ${place.admin.token}` } }).then((r) => r.status);
      assert.equal(await ask('GET', '/api/reports/finance'), 200);
      assert.equal(await fetch(`http://127.0.0.1:${listening.address().port}/api/reports/finance`).then((r) => r.status), 401);
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(await ask(method, '/api/orders'), 403, method);
    } finally {
      delete process.env.REPORTS_ONLY; subscriptions.initSubscriptionScheduler = initSubscriptionScheduler; require.cache[file] = kept;
      listening?.closeAllConnections(); listening?.close();
    }
  });
});
