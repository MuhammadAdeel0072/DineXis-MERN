// Runs all the time beside the database: a full copy once a day, and every
// minute the changes since then. So at most a few minutes are ever lost.
// Every file also goes to a second place. See docs/BACKUP.md.
//
//   MONGO_URI        a user with the "backup" role, on a replica set
//   BACKUP_KEY       32 random bytes in base64; keep it away from the backups
//   BACKUP_DIR       where the files go
//   BACKUP_COPY_DIR  the second place: storage of another provider
//   BACKUP_SECONDS   between slices (60)      BACKUP_FULL_HOURS  (24)
//   BACKUP_KEEP_DAYS (14)                     BACKUP_PORT        status page (9100)
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { lock, list, chain, nameOf, compare, sha, readKey } = require('./files');

const env = process.env;
const DIR = env.BACKUP_DIR || '/backups';
const COPY = env.BACKUP_COPY_DIR || '';
const SECONDS = Number(env.BACKUP_SECONDS) || 60;
const FULL_HOURS = Number(env.BACKUP_FULL_HOURS) || 24;
const KEEP_DAYS = Number(env.BACKUP_KEEP_DAYS) || 14;
const WHO = [`--uri=${env.MONGO_URI}`];
const status = { startedAt: new Date(), lastFullAt: null, lastLogAt: null, lastCopyAt: null, coveredTo: null, problem: null };

// Error texts can hold the database address with its password.
const clean = (text) => String(text).replace(/mongodb(\+srv)?:\/\/\S+/g, 'mongodb://…').slice(0, 500);
const say = (level, message) => console.log(JSON.stringify({ at: new Date().toISOString(), level, message: clean(message) }));

const ask = (script) => new Promise((resolve, reject) => {
  execFile('mongosh', [env.MONGO_URI, '--quiet', '--eval', script], { timeout: 60000 }, (error, out, err) => (error ? reject(new Error(clean(err || error.message))) : resolve(JSON.parse(out.trim().split('\n').at(-1)))));
});
const ends = () => ask(`const log = db.getSiblingDB('local').oplog.rs; const t = (d) => ({ s: d.ts.getHighBits(), i: d.ts.getLowBits() });
  print(JSON.stringify({ first: t(log.find().sort({ $natural: 1 }).limit(1).next()), last: t(log.find().sort({ $natural: -1 }).limit(1).next()) }))`);

/** Run mongodump and lock what it writes. Nothing is kept unless it ended well. */
const dump = async (args, nameFor) => {
  const child = spawn('mongodump', [...WHO, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  const closed = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`mongodump failed: ${clean(err)}`)))); });
  closed.catch(() => {});
  const name = await nameFor();
  const keep = await lock(child.stdout, DIR, name);
  try { await closed; } catch (error) { fs.rmSync(path.join(DIR, `${name}.part`), { force: true }); throw error; }
  await keep();
  return name;
};

const takeFull = async () => {
  const { last: from } = await ends();
  // Where it ends is known only afterwards, and the name is part of the lock.
  const file = path.join(DIR, `full-${Date.now()}.tmp`);
  const child = spawn('mongodump', [...WHO, '--oplog', '--gzip', `--archive=${file}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  fs.closeSync(fs.openSync(file, 'a', 0o600));
  try {
    await new Promise((resolve, reject) => { child.on('error', reject); child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`mongodump failed: ${clean(err)}`)))); });
    const { last: to } = await ends();
    const name = nameOf('full', from, to);
    await (await lock(fs.createReadStream(file), DIR, name))();
    status.lastFullAt = new Date();
    say('info', `Full copy ${name}, ${Math.round(fs.statSync(path.join(DIR, name)).size / 1024)} KB`);
  } finally { fs.rmSync(file, { force: true }); }
};

const stamp = ({ s, i }) => `{"$timestamp":{"t":${s},"i":${i}}}`;
const takeLog = async (from) => {
  const { first, last } = await ends();
  if (compare(first, from) > 0) return false; // the database no longer has them all
  if (compare(last, from) > 0) {
    // Everything but the database's own notes and its list of users.
    const query = `{"ts":{"$gt":${stamp(from)},"$lte":${stamp(last)}},"op":{"$ne":"n"},"ns":{"$not":{"$regex":"^(config|local)\\\\.|^admin\\\\.system"}}}`;
    await dump(['-d', 'local', '-c', 'oplog.rs', `--query=${query}`, '-o', '-'], async () => nameOf('log', from, last));
  }
  status.coveredTo = new Date(last.s * 1000);
  status.lastLogAt = new Date();
  return true;
};

/** Every file also in the second place, read back and compared. */
const copyAll = async () => {
  if (!COPY) return;
  const there = new Set(list(COPY).map((f) => f.name));
  for (const { name } of list(DIR)) {
    if (there.has(name)) continue;
    const part = path.join(COPY, `${name}.part`);
    await fs.promises.copyFile(path.join(DIR, name), part);
    if (await sha(part) !== await sha(path.join(DIR, name))) throw new Error(`The second copy of ${name} differs`);
    await fs.promises.rename(part, path.join(COPY, name));
  }
  status.lastCopyAt = new Date();
};

/** Old files go, but the two newest full copies always stay. */
const tidy = (dir) => {
  const files = list(dir); const fulls = files.filter((f) => f.kind === 'full');
  const old = Date.now() / 1000 - KEEP_DAYS * 24 * 3600;
  const kept = fulls.filter((f, i) => i >= fulls.length - 2 || f.to.s >= old);
  if (!kept.length) return;
  for (const f of files) if (f.kind === 'full' ? !kept.includes(f) : compare(f.to, kept[0].from) < 0) fs.rmSync(path.join(dir, f.name));
};

const round = async () => {
  let now = chain(DIR);
  const due = !now || Date.now() / 1000 - now.full.to.s > FULL_HOURS * 3600;
  if (due || now.gap) { await takeFull(); now = chain(DIR); }
  if (!status.lastFullAt) status.lastFullAt = new Date(now.full.to.s * 1000);
  const logs = list(DIR).filter((f) => f.kind === 'log');
  // Go on from the last slice, so that older full copies keep an unbroken line.
  const from = logs.length && compare(logs.at(-1).to, now.full.from) >= 0 ? logs.at(-1).to : now.full.from;
  if (!(await takeLog(from))) {
    say('error', 'The database no longer holds all changes since the last slice. Taking a new full copy.');
    await takeFull(); await takeLog(chain(DIR).full.from);
  }
  await copyAll();
  tidy(DIR); if (COPY) tidy(COPY);
};

const main = async () => {
  readKey();
  for (const dir of [DIR, COPY].filter(Boolean)) {
    fs.mkdirSync(dir, { recursive: true });
    for (const name of fs.readdirSync(dir)) if (/^(full|log)-.*\.(part|tmp)$/.test(name)) fs.rmSync(path.join(dir, name)); // from an earlier run that was cut off
  }
  if (!COPY) say('warn', 'BACKUP_COPY_DIR is not set: there is no second copy');
  http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ...status, secondCopy: Boolean(COPY), seconds: SECONDS, fullHours: FULL_HOURS })); }).listen(Number(env.BACKUP_PORT) || 9100);
  let ended = false; let wake;
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { ended = true; wake?.(); setTimeout(() => process.exit(0), 8000).unref(); });
  while (!ended) {
    const from = Date.now();
    try { await round(); if (status.problem) say('info', 'Backups work again'); status.problem = null; } catch (error) { status.problem = clean(error.message); say('error', `Backup failed: ${error.message}`); }
    if (!ended) await new Promise((resolve) => { wake = resolve; setTimeout(resolve, Math.max(1000, SECONDS * 1000 - (Date.now() - from))); });
  }
  process.exit(0);
};
main().catch((error) => { say('error', error.message); process.exit(1); });
