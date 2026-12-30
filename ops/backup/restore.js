// Puts a backup into an EMPTY database, and says how long it took.
//   node restore.js <address of the empty database> [--from <folder>] [--at 2026-12-28T18:30:00Z]
// Needs BACKUP_KEY. --from: the second copy, when the first place is gone.
// --at: as it was then, for example just before a mistake.
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chain, settles, unlock } = require('./files');

const args = process.argv.slice(2);
const option = (name) => { const at = args.indexOf(name); return at < 0 ? undefined : args.splice(at, 2)[1]; };
const dir = option('--from') || process.env.BACKUP_DIR || '/backups';
const at = option('--at');
const [uri] = args;
const clean = (text) => String(text).replace(/mongodb(\+srv)?:\/\/\S+/g, 'mongodb://…');

const run = (extra) => new Promise((resolve, reject) => {
  const child = spawn('mongorestore', [`--uri=${uri}`, ...extra], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
  child.on('error', reject);
  child.on('close', (code) => (code === 0 && !/[1-9]\d* document\(s\) failed/.test(err) ? resolve() : reject(new Error(`mongorestore failed: ${clean(err)}`))));
});

const main = async () => {
  if (!uri) throw new Error('Say which empty database to restore into');
  const started = Date.now();
  const until = at && { s: Math.floor(Date.parse(at) / 1000) + 1, i: 0 };
  if (at && Number.isNaN(until.s)) throw new Error('--at must look like 2026-12-28T18:30:00Z');
  const found = chain(dir, until);
  if (!found) throw new Error(`No full copy${at ? ' from before that time' : ''} in ${dir}`);
  if (found.gap) console.log(`WARNING: a slice is missing before ${found.gap}. Restoring up to the gap.`);
  if (at && found.end.s < until.s - 1) console.log('WARNING: the backups end before that time.');

  const used = execFileSync('mongosh', [uri, '--quiet', '--eval', "print(db.adminCommand({ listDatabases: 1 }).databases.filter((d) => !['admin', 'config', 'local'].includes(d.name) && db.getSiblingDB(d.name).getCollectionNames().length).map((d) => d.name).join())"], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  if (used) throw new Error(`Refused: that database is not empty (${used}). A restore never overwrites.`);

  const work = fs.mkdtempSync(path.join(process.env.RESTORE_WORK_DIR || os.tmpdir(), 'restore-'));
  try {
    console.log(`Full copy of ${new Date(found.full.to.s * 1000).toISOString()} and ${found.logs.length} slices`);
    const archive = path.join(work, 'full'); const log = path.join(work, 'oplog.bson'); const empty = path.join(work, 'empty');
    fs.mkdirSync(empty); fs.writeFileSync(log, '');
    // Everything is unlocked and proven unchanged before the first byte is used.
    await unlock(dir, found.full.name, archive);
    for (const slice of found.logs) await unlock(dir, slice.name, log, undefined, true);
    // The slices begin before the full copy does, so they also hold what changed
    // while it was made. mongorestore cannot leave out admin and replay the
    // copy's own log in one go; that log is only needed when no slice reaches its end.
    if (settles(found)) await run(['--gzip', `--archive=${archive}`, '--nsExclude=admin.*', '--nsExclude=config.*']);
    else {
      console.log('WARNING: no slices reach the end of the full copy. Its own log is used, and the old database users come with it.');
      await run(['--gzip', `--archive=${archive}`, '--oplogReplay']);
    }
    if (fs.statSync(log).size) await run(['--oplogReplay', `--oplogFile=${log}`, ...(until ? [`--oplogLimit=${until.s}:0`] : []), empty]);
    console.log(`Restored up to ${new Date(Math.min(found.end.s, until ? until.s - 1 : Infinity) * 1000).toISOString()} in ${Math.round((Date.now() - started) / 1000)} s`);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
};
main().catch((error) => { console.error(clean(error.message)); process.exit(1); });
