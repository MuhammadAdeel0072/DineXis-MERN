// The files a restore depends on. No database is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { chain, lock, settles, unlock } = require('../../ops/backup/files');

const key = crypto.randomBytes(32);
const place = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinexis-backup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const slice = async (dir, name, data) => (await lock(Readable.from(data.length ? [Buffer.from(data)] : []), dir, name, key))();
const NAMES = ['log-1_1-2_1.dxb', 'log-2_1-3_1.dxb', 'log-3_1-4_1.dxb'];

test('a quiet minute without changes does not stop a restore', async (t) => {
  const dir = place(t); const target = path.join(dir, 'all');
  await slice(dir, NAMES[0], 'before,'); await slice(dir, NAMES[1], ''); await slice(dir, NAMES[2], 'after');
  for (const name of NAMES) await unlock(dir, name, target, key, true);
  assert.equal(fs.readFileSync(target, 'utf8'), 'before,after');
});

for (const [what, data] of [['a slice', 'some changes'], ['an empty slice', '']]) {
  test(`${what} that was changed, renamed, cut short or locked with another key is refused, and leaves nothing`, async (t) => {
    const dir = place(t); const target = path.join(dir, 'all'); const [name, other] = NAMES;
    const file = path.join(dir, name);
    await slice(dir, name, data);
    const good = fs.readFileSync(file);
    fs.writeFileSync(target, 'kept');
    const refused = async (from, asKey, message) => {
      await assert.rejects(unlock(dir, from, target, asKey, true), message);
      assert.equal(fs.readFileSync(target, 'utf8'), 'kept');
    };
    for (const at of [15, good.length - 1]) {
      const bad = Buffer.from(good); bad[at] ^= 1;
      fs.writeFileSync(file, bad);
      await refused(name, key, /damaged or was changed/);
    }
    fs.writeFileSync(file, good.subarray(0, 30));
    await refused(name, key, /not complete/);
    fs.writeFileSync(path.join(dir, other), good);
    await refused(other, key, /damaged or was changed/);
    await refused(other, crypto.randomBytes(32), /another BACKUP_KEY/);
  });
}

test('a full copy counts as whole only when a slice reaches its end', (t) => {
  const dir = place(t);
  const add = (name) => fs.writeFileSync(path.join(dir, name), '');
  add('full-5_1-8_1.dxb');
  assert.equal(settles(chain(dir)), false, 'no slices at all');
  add('log-5_1-7_1.dxb');
  assert.equal(settles(chain(dir)), false, 'the slices end too early');
  add('log-7_1-9_1.dxb');
  assert.equal(settles(chain(dir)), true);
  fs.rmSync(path.join(dir, 'log-5_1-7_1.dxb'));
  const broken = chain(dir);
  assert.equal(settles(broken), false, 'the first slice is missing');
  assert.deepEqual(broken.logs.map((l) => l.name), ['log-7_1-9_1.dxb'], 'the next one is still used');
  add('log-10_1-11_1.dxb');
  assert.equal(chain(dir).gap, 'log-10_1-11_1.dxb');
});
