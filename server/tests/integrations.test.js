// Phase 8A: connections, locked credentials, the list of work, and who may do what.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { real, skipNote, as, open, ok, status, person, employ, request, outside, work, jobs, connection, enable, useSafepay, usePra, mongoose, test: check } = require('./helpers/integrations');

describe('Connections to other services', { skip: real ? false : skipNote }, () => {
  let place;
  const { KEYS } = outside;
  before(() => outside.connect());
  after(() => outside.disconnect());
  beforeEach(async () => { place = await open(); outside.reset(); });
  const overview = (who = place.admin) => ok(as(who, 'GET', '/api/integrations'));
  const db = (name) => mongoose.connection.db.collection(name);
  const audits = async () => (await db('auditlogs').find({ action: /^integration/ }).toArray());

  test('everything is off at first and nothing is sent', async () => {
    const { connections, worker, providers } = await overview();
    assert.deepEqual([connections, worker.running, providers.map((p) => p.key).sort()], [[], false, ['claude', 'pra', 'safepay', 'xero']]);
    assert.deepEqual(await ok(request('GET', '/api/online')), { available: false });
    assert.deepEqual(await ok(as(place.admin, 'GET', '/api/assistant')), { on: false, notes: [] });
    await place.order();
    assert.deepEqual([await work(), await jobs(), outside.requests], [{}, [], []]);
  });

  test('credentials are locked in the database and never shown, logged or audited', async () => {
    const saved = await connection(place, { provider: 'safepay', environment: 'sandbox', secrets: KEYS.safepay });
    assert.deepEqual([saved.secrets.secretKey.saved, saved.secrets.secretKey.hint], [true, 'ests']);
    await check(place, saved._id);
    const everywhere = JSON.stringify([saved, await overview(), await db('integrationconnections').find().toArray(), await db('auditlogs').find().toArray()]);
    for (const secret of Object.values(KEYS.safepay)) assert.equal(everywhere.includes(secret), false);
    const list = await audits();
    assert.deepEqual(list.map((a) => a.action), ['integration.changed', 'integration.tested']);
    assert.match(list[0].summary, /Secret key \(new\)/);
  });

  test('a credential moved to another connection or changed by hand does not open', async () => {
    const [one, two] = [await connection(place, { provider: 'safepay', environment: 'sandbox', secrets: KEYS.safepay }), await connection(place, { provider: 'safepay', environment: 'production', secrets: KEYS.safepay })];
    const id = (c) => new mongoose.Types.ObjectId(c._id);
    const { secrets } = await db('integrationconnections').findOne({ _id: id(one) });
    await db('integrationconnections').updateOne({ _id: id(two) }, { $set: { 'secrets.secretKey': secrets.secretKey } });
    const res = await as(place.admin, 'POST', `/api/integrations/connections/${two._id}/test`);
    assert.equal(res.body.health?.state === 'ok', false);
    assert.equal(outside.requests.length, 0, 'nothing was sent with it');
  });

  test('a new server key: old credentials still open while the old key is there', async () => {
    const saved = await connection(place, { provider: 'safepay', environment: 'sandbox', secrets: KEYS.safepay });
    const old = process.env.INTEGRATIONS_KEY;
    try {
      process.env.INTEGRATIONS_KEY = crypto.randomBytes(32).toString('base64');
      assert.notEqual((await as(place.admin, 'POST', `/api/integrations/connections/${saved._id}/test`)).body.health?.state, 'ok');
      process.env.INTEGRATIONS_KEY_PREVIOUS = old;
      assert.equal((await check(place, saved._id)).health.state, 'ok');
      delete process.env.INTEGRATIONS_KEY;
      delete process.env.INTEGRATIONS_KEY_PREVIOUS;
      assert.equal(await status(as(place.admin, 'PUT', '/api/integrations/connections', { provider: 'claude', environment: 'production', secrets: KEYS.claude })), 409, 'nothing is saved unlocked');
    } finally { process.env.INTEGRATIONS_KEY = old; delete process.env.INTEGRATIONS_KEY_PREVIOUS; }
  });

  test('switching on needs every field and a test that really worked', async () => {
    const saved = await connection(place, { provider: 'safepay', environment: 'production', secrets: { publicKey: KEYS.safepay.publicKey } });
    assert.match((await enable(place, saved._id)).body.message, /Secret key/);
    await connection(place, { provider: 'safepay', environment: 'production', secrets: { secretKey: 'wrong-secret-key', webhookSecret: KEYS.safepay.webhookSecret } });
    assert.match((await enable(place, saved._id)).body.message, /Test the connection/);
    const tested = await check(place, saved._id);
    assert.equal(tested.health.state, 'problem');
    assert.equal(JSON.stringify(tested).includes('wrong-secret-key'), false);
    assert.equal(await status(enable(place, saved._id)), 409);
    await connection(place, { provider: 'safepay', environment: 'production', secrets: { secretKey: KEYS.safepay.secretKey } });
    outside.environment = 'production';
    assert.equal((await check(place, saved._id)).health.state, 'ok');
    assert.equal((await ok(enable(place, saved._id))).enabled, true);
    assert.equal(await status(as(place.admin, 'DELETE', `/api/integrations/connections/${saved._id}/credentials`)), 409, 'not while it is on');
    await ok(enable(place, saved._id, false));
    const empty = await ok(as(place.admin, 'DELETE', `/api/integrations/connections/${saved._id}/credentials`));
    assert.equal(empty.secrets.secretKey.saved, false);
  });

  test('the sandbox cannot take customers’ orders', async () => {
    const saved = await useSafepay(place, { environment: 'sandbox' });
    assert.match((await enable(place, saved._id)).body.message, /only for test payments/);
  });

  test('settings are checked; unknown fields and providers are refused', async () => {
    const put = (body) => as(place.admin, 'PUT', '/api/integrations/connections', body);
    assert.equal(await status(put({ provider: 'nobody', environment: 'sandbox' })), 404);
    assert.equal(await status(put({ provider: 'constructor', environment: 'sandbox' })), 404);
    assert.equal(await status(put({ provider: 'pra', environment: 'space' })), 400);
    assert.equal(await status(put({ provider: 'pra', environment: 'sandbox', settings: { posId: 'abc' } })), 400);
    assert.equal(await status(put({ provider: 'pra', environment: 'sandbox', settings: { pctCode: '12' } })), 400);
    assert.equal(await status(put({ provider: 'safepay', environment: 'sandbox', settings: { minutes: 1 } })), 400);
    const saved = await ok(put({ provider: 'pra', environment: 'sandbox', settings: { posId: '12', surprise: 1 } }));
    assert.deepEqual(saved.settings, { posId: '12' });
  });

  test('only the owner manages; a manager can be allowed to look, without settings', async () => {
    const saved = await useSafepay(place);
    const manager = await employ(await person('manager'), 'Manager');
    const cashier = await person('cashier');
    const calls = [['PUT', '/connections'], ['POST', `/connections/${saved._id}/test`], ['PUT', `/connections/${saved._id}/enabled`], ['DELETE', `/connections/${saved._id}/credentials`], ['POST', `/connections/${saved._id}/test-payment`], ['GET', '/webhooks'], ['GET', '/accounting'], ['POST', '/accounting/send-missing'], ['POST', `/jobs/${saved._id}/retry`], ['POST', `/jobs/${saved._id}/decide`], ['POST', `/payments/${saved._id}/return`]];
    for (const who of [manager, cashier, place.chef, place.rider, place.customer]) {
      for (const [method, url] of calls) assert.equal(await status(as(who, method, `/api/integrations${url}`, {})), 403, `${who.name} ${url}`);
      assert.equal(await status(as(who, 'GET', '/api/integrations')), 403, who.name);
    }
    assert.equal(await status(request('GET', '/api/integrations')), 401);
    const url = `/api/staff/${manager.staffId}/permissions`;
    const usual = (await ok(as(place.admin, 'GET', url))).permissions.filter((p) => p.allowed).map((p) => p.key);
    await ok(as(place.admin, 'PUT', url, { allowed: [...usual, 'integrations.view'] }));
    const seen = await overview(manager);
    assert.deepEqual([seen.mayManage, seen.providers, seen.server, seen.connections[0].settings, seen.connections[0].secrets, seen.connections[0].webhookUrl], [false, undefined, undefined, undefined, undefined, undefined]);
    for (const [method, path] of calls) assert.equal(await status(as(manager, method, `/api/integrations${path}`, {})), 403, path);
  });

  test('work is done once, by one worker, and waits while the connection is off', async () => {
    const saved = await usePra(place);
    const cashier = await person('cashier');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    const sell = () => ok(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 1 }], orderType: 'pickup', payment: { method: 'cash', tendered: 500 } }));
    await sell(); await sell(); await sell();
    await ok(enable(place, saved._id, false));
    await work();
    assert.equal(outside.bills.length, 0);
    await ok(enable(place, saved._id));
    await work(3600000);
    await Promise.all([work(), work(), work()]);
    assert.deepEqual([outside.bills.length, new Set(outside.bills.map((b) => b.USIN)).size], [3, 3]);
    assert.deepEqual((await jobs()).map((j) => j.status), ['done', 'done', 'done']);
  });

  test('a provider that is down is tried again later, then a person can', async () => {
    await usePra(place);
    const cashier = await person('cashier');
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 0 }));
    outside.trouble = [() => ({ status: 429, body: { message: 'Slow down' } })];
    await ok(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 1 }], orderType: 'pickup', payment: { method: 'cash', tendered: 500 } }));
    await work();
    let [job] = await jobs();
    assert.deepEqual([job.status, job.attempts, job.nextAt > new Date()], ['waiting', 1, true]);
    for (let i = 0; i < 8; i += 1) await work(48 * 3600000);
    [job] = await jobs();
    assert.deepEqual([job.status, /429/.test(job.error)], ['failed', true]);
    assert.equal((await overview()).attention.jobs, 1);
    outside.trouble = [];
    await ok(as(place.admin, 'POST', `/api/integrations/jobs/${job._id}/retry`));
    await work();
    [job] = await jobs();
    assert.deepEqual([job.status, outside.bills.length], ['done', 1]);
    assert.equal(await status(as(place.admin, 'POST', `/api/integrations/jobs/${job._id}/retry`)), 409);
  });

  test('the scheduler address needs its secret', async () => {
    assert.equal(await status(request('GET', '/api/cron/integrations')), 401);
    assert.equal(await status(request('GET', '/api/cron/integrations', { headers: { authorization: 'Bearer wrong' } })), 401);
    const done = await ok(request('GET', '/api/cron/integrations', { headers: { authorization: 'Bearer cron-only-secret' } }));
    assert.equal(done.ok, true);
    assert.deepEqual((({ mode, running }) => ({ mode, running }))((await overview()).worker), { mode: 'scheduler', running: true });
  });
});
