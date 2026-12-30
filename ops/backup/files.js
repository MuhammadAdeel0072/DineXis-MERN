// Backup files: their names, and how they are locked.
//
// A full copy is   full-<from>-<to>.dxb    consistent at <to>
// A log slice is   log-<from>-<to>.dxb     every change after <from>, up to <to>
// <from> and <to> are the database's own clock: seconds_counter.
//
// Inside: "DXB1", 8 bytes naming the key, 12 random bytes, the data, 16 bytes
// that prove nothing was changed. The name is part of that proof, so a file
// cannot be passed off as another one. AES-256-GCM, with BACKUP_KEY.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Readable, Transform } = require('node:stream');

const MAGIC = Buffer.from('DXB1');
const HEAD = 24; const TAG = 16;
const NAME = /^(full|log)-(\d+)_(\d+)-(\d+)_(\d+)\.dxb$/;

const readKey = (text = process.env.BACKUP_KEY) => {
  const key = Buffer.from(String(text || ''), 'base64');
  if (key.length !== 32) throw new Error('BACKUP_KEY must be 32 random bytes in base64: openssl rand -base64 32');
  return key;
};
const keyName = (key) => crypto.createHash('sha256').update('dinexis-backup').update(key).digest().subarray(0, 8);

const time = (text) => { const [s, i] = text.split('_').map(Number); return { s, i }; };
const text = ({ s, i }) => `${s}_${i}`;
const compare = (a, b) => a.s - b.s || a.i - b.i;
const nameOf = (kind, from, to) => `${kind}-${text(from)}-${text(to)}.dxb`;
const parse = (name) => { const m = NAME.exec(name); return m && { name, kind: m[1], from: time(`${m[2]}_${m[3]}`), to: time(`${m[4]}_${m[5]}`) }; };
const list = (dir) => fs.readdirSync(dir).map(parse).filter(Boolean).sort((a, b) => compare(a.to, b.to) || compare(a.from, b.from));

/** Lock what `source` gives into dir/name. Never leaves half a file under that name. */
const lock = async (source, dir, name, key = readKey()) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name));
  let first = true;
  const frame = new Transform({
    transform(chunk, _, done) { if (first) { this.push(Buffer.concat([MAGIC, keyName(key), iv])); first = false; } done(null, chunk); },
    flush(done) { if (first) this.push(Buffer.concat([MAGIC, keyName(key), iv])); this.push(cipher.getAuthTag()); done(); },
  });
  const part = path.join(dir, `${name}.part`);
  await pipeline(source, cipher, frame, fs.createWriteStream(part, { mode: 0o600 }));
  const handle = await fs.promises.open(part, 'r+'); await handle.sync(); await handle.close();
  return () => fs.promises.rename(part, path.join(dir, name));
};

/** Unlock into a file. It fails, and leaves nothing, if one byte was changed. */
const unlock = async (dir, name, target, key = readKey(), append = false) => {
  const file = path.join(dir, name);
  const { size } = await fs.promises.stat(file);
  const handle = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(HEAD); const tag = Buffer.alloc(TAG);
  try {
    if (size < HEAD + TAG) throw new Error(`${name} is not complete`);
    await handle.read(head, 0, HEAD, 0); await handle.read(tag, 0, TAG, size - TAG);
  } finally { await handle.close(); }
  if (!head.subarray(0, 4).equals(MAGIC)) throw new Error(`${name} is not a DineXis backup`);
  if (!head.subarray(4, 12).equals(keyName(key))) throw new Error(`${name} was locked with another BACKUP_KEY`);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(12, 24));
  decipher.setAAD(Buffer.from(name)); decipher.setAuthTag(tag);
  const before = append && fs.existsSync(target) ? fs.statSync(target).size : 0;
  try {
    // A quiet minute gives a slice without data. Its proof is still checked.
    const data = size > HEAD + TAG ? fs.createReadStream(file, { start: HEAD, end: size - TAG - 1 }) : Readable.from([]);
    await pipeline(data, decipher, fs.createWriteStream(target, { mode: 0o600, flags: append ? 'a' : 'w' }));
  } catch (error) {
    if (append) fs.truncateSync(target, before); else fs.rmSync(target, { force: true });
    throw new Error(`${name} is damaged or was changed: ${error.message}`, { cause: error });
  }
};

/** The newest full copy up to `at`, and every slice after it without a gap. */
const chain = (dir, at = { s: Infinity, i: 0 }) => {
  const files = list(dir);
  const full = files.filter((f) => f.kind === 'full' && compare(f.to, at) <= 0).at(-1);
  if (!full) return null;
  const logs = []; let end = full.from;
  for (const log of files.filter((f) => f.kind === 'log').sort((a, b) => compare(a.from, b.from))) {
    if (compare(log.to, end) <= 0) continue;
    // A slice that begins while the full copy was made still joins it: the copy's own log fills the start.
    if (compare(log.from, end) > 0 && (logs.length || compare(log.from, full.to) > 0)) return { full, logs, end: compare(end, full.to) > 0 ? end : full.to, gap: log.name };
    if (compare(log.from, at) > 0) break;
    logs.push(log); end = log.to;
  }
  return { full, logs, end: compare(end, full.to) > 0 ? end : full.to };
};

/** Whether the slices alone hold every change made while the full copy was taken. */
const settles = ({ full, logs }) => logs.length > 0 && compare(logs[0].from, full.from) <= 0 && compare(logs.at(-1).to, full.to) >= 0;

const sha = async (file) => { const hash = crypto.createHash('sha256'); await pipeline(fs.createReadStream(file), hash); return hash.digest('hex'); };

module.exports = { lock, unlock, list, chain, settles, parse, nameOf, compare, sha, readKey };
