// Phase 8F: the assistant sees totals only, within what the person may see.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { real, skipNote, as, open, ok, status, person, outside, connection, enable, mongoose, test: check, cook, deliver } = require('./helpers/integrations');

describe('The assistant', { skip: real ? false : skipNote }, () => {
  let place; let manager; let saved;
  before(() => outside.connect());
  after(() => outside.disconnect());
  beforeEach(async () => {
    place = await open(); outside.reset();
    manager = await person('manager');
    saved = await connection(place, { provider: 'claude', environment: 'production', secrets: outside.KEYS.claude, settings: { agreed: true, monthly: 3 } });
    await check(place, saved._id);
    await ok(enable(place, saved._id));
  });
  const ask = (body = { topic: 'overview' }, who = place.admin) => as(who, 'POST', '/api/assistant', body);
  const sent = () => outside.questions.at(-1).messages[0].content;

  test('it needs the owner’s agreement to send figures', async () => {
    const res = await as(place.admin, 'PUT', '/api/integrations/connections', { provider: 'claude', environment: 'production', settings: { agreed: false } });
    assert.equal(res.status, 409);
    await ok(enable(place, saved._id, false));
    assert.equal(await status(ask()), 409);
    assert.equal(outside.questions.length, 0);
  });

  test('it gets totals, never who the guests or staff are', async () => {
    const order = await place.order();
    await cook(place, order._id); await deliver(place, order._id);
    await ok(as(place.customer, 'POST', `/api/orders/${order._id}/review`, { rating: 1, comment: 'Call me on 03009998877' })).catch(() => {});
    const cancelled = await place.order();
    await ok(as(place.admin, 'PUT', `/api/orders/${cancelled._id}/status`, { status: 'CANCELLED', reason: 'Rude guest Bilal' }));
    for (const topic of ['overview', 'sales', 'service']) {
      const note = await ok(ask({ topic }));
      assert.equal(note.summary, outside.answer.summary);
      const all = JSON.stringify(outside.questions.at(-1));
      for (const secret of ['0300', 'House 1', '@example.test', 'Bilal', 'Call me', String(order._id), outside.KEYS.claude.apiKey]) assert.equal(all.includes(secret), false, `${topic} ${secret}`);
    }
    const { tools, tool_choice: choice } = outside.questions[0];
    assert.deepEqual([tools, choice], [undefined, undefined], 'it can only write text');
  });

  test('a manager gets no costs or profit, neither by topic nor inside another', async () => {
    await ok(as(place.admin, 'POST', '/api/expenses', { title: 'Rent', amount: 77777, category: 'Rent', paidFrom: 'Bank' }));
    assert.equal(await status(ask({ topic: 'costs' }, manager)), 403);
    await ok(ask({ topic: 'overview' }, manager));
    assert.equal(/77777|leftOver|foodShare/.test(sent()), false);
    await ok(ask({ topic: 'costs' }));
    assert.equal(sent().includes('77777'), true);
    assert.deepEqual((await ok(as(manager, 'GET', '/api/assistant'))).topics.map((t) => t.key).includes('costs'), false);
    for (const who of [place.chef, place.rider, place.customer]) assert.equal(await status(ask({}, who)), 403);
  });

  test('notes are private; a person decides on suggestions and nothing else changes', async () => {
    const before1 = await mongoose.connection.db.collection('products').find().toArray();
    const note = await ok(ask());
    const [suggestion] = note.suggestions;
    const decide = (accepted, who = place.admin) => as(who, 'PUT', `/api/assistant/${note._id}/suggestions/${suggestion._id}`, { accepted });
    assert.equal(suggestion.state, 'open');
    assert.deepEqual([(await ok(as(manager, 'GET', '/api/assistant'))).notes.length, await status(decide(true, manager)), await status(decide('yes'))], [0, 404, 400]);
    assert.equal((await ok(decide(true))).suggestions[0].state, 'accepted');
    assert.deepEqual(await mongoose.connection.db.collection('products').find().toArray(), before1);
    assert.equal((await ok(as(place.admin, 'GET', '/api/assistant'))).notes.length, 1);
  });

  test('the monthly limit holds, also for several at once', async () => {
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => ask()));
    assert.deepEqual([all.filter((r) => r.status === 201).length <= 3, outside.questions.length <= 3], [true, true]);
    for (let i = 0; i < 3; i += 1) await ask();
    assert.equal(outside.questions.length, 3);
    assert.equal(await status(ask()), 409);
  });

  test('an answer that was refused, cut off or failed is an error, not a note', async () => {
    outside.stopReason = 'refusal';
    assert.match((await ask()).body.message, /declined|Server Error/);
    outside.stopReason = 'max_tokens';
    assert.equal(await status(ask()), 502);
    outside.stopReason = 'end_turn';
    outside.trouble = [() => ({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'bad' } } })];
    assert.equal(await status(ask()), 502);
    assert.equal((await ok(as(place.admin, 'GET', '/api/assistant'))).notes.length, 0);
    assert.equal(await status(ask({ topic: 'constructor' })), 400);
  });
});
