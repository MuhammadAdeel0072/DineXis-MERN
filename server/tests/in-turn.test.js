// Orders are saved one after the other, and one that hangs stops nobody.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runInTurn } = require('../services/transaction');

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const run = (work) => work();

test('work runs in turn, in the order it came, also after a failure', async () => {
  let running = 0; const done = [];
  const job = (n) => runInTurn(async () => {
    running += 1; assert.equal(running, 1, 'only one at a time');
    await wait(10); running -= 1; done.push(n);
    if (n === 2) throw new Error('no stock');
    return n;
  }, run);
  const answers = await Promise.allSettled([1, 2, 3, 4].map(job));
  assert.deepEqual(done, [1, 2, 3, 4]);
  assert.deepEqual(answers.map((a) => a.value ?? a.reason.message), [1, 'no stock', 3, 4]);
});

test('one that hangs holds up the next for 3 seconds at most', async () => {
  runInTurn(() => new Promise(() => {}), run);
  const from = Date.now();
  assert.equal(await runInTurn(async () => 'saved', run), 'saved');
  assert.ok(Date.now() - from >= 2900 && Date.now() - from < 4500);
});
