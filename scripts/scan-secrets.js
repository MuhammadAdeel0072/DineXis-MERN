// Looks for secrets in what Git holds. Binary files too: the key that leaked
// from this repository sat in a database file, which common scanners skip.
//   node scripts/scan-secrets.js             the files of this commit
//   node scripts/scan-secrets.js --history   everything ever committed
// It prints where a secret is and a fingerprint, never the secret.
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

const PATTERNS = {
  'Stripe or Clerk secret key': /\b(?:sk|rk)_(?:test|live)_[A-Za-z0-9]{20,}/g,
  'webhook secret': /\bwhsec_[A-Za-z0-9+/=]{24,}/g,
  'Anthropic key': /\bsk-ant-[A-Za-z0-9_-]{24,}/g,
  'AWS key': /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  'Google key': /\bAIza[A-Za-z0-9_-]{35}\b/g,
  'GitHub token': /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})/g,
  'Slack token': /\bxox[abprs]-[A-Za-z0-9-]{20,}/g,
  'Vercel or npm token': /\b(?:vc[pk]_|npm_)[A-Za-z0-9]{30,}/g,
  'private key': /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{20,}/g,
  'database address with a password': /\bmongodb(?:\+srv)?:\/\/[^\s:@/"'`<>${}]+:[^\s@/"'`<>${}]{4,}@[A-Za-z0-9.-]+/g,
  'signed token': /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}/g,
};
// Known and dealt with, by fingerprint. Say what it is and what was done.
const KNOWN = {
  '32fcaa9eda': 'Clerk test-mode key in the old .refact index; no longer used by the code. The owner revokes it (docs/SECURITY.md).',
};
// Examples such as mongodb://USER:PASSWORD@CLUSTER are not secrets.
const EXAMPLE = /USER|PASSWORD|example|localhost|127\.0\.0\.1|x{6}/i;

const fingerprint = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 10);
const find = (bytes) => {
  const texts = [bytes.toString('latin1')];
  if (bytes.includes(0)) texts.push(texts[0].replace(/\0/g, '')); // UTF-16
  return Object.entries(PATTERNS).flatMap(([kind, pattern]) => [...new Set(texts.flatMap((t) => t.match(pattern) || []))]
    .filter((hit) => !(kind.startsWith('database') && EXAMPLE.test(hit))).map((hit) => ({ kind, id: fingerprint(hit) })));
};

const git = (args, input) => {
  const run = spawnSync('git', args, { input, maxBuffer: 2 ** 31 - 1 });
  if (run.status !== 0) throw new Error(String(run.stderr));
  return run.stdout;
};
const main = () => {
  const history = process.argv.includes('--history');
  const files = new Map(); // object id -> path
  if (history) for (const line of git(['rev-list', '--all', '--objects']).toString().split('\n')) { const at = line.indexOf(' '); if (at > 0) files.set(line.slice(0, at), line.slice(at + 1)); }
  else for (const line of git(['ls-files', '-s', '-z']).toString().split('\0')) { const [, id, name] = /^\d+ (\w+) \d+\t(.*)$/s.exec(line) || []; if (id) files.set(id, name); }
  const out = git(['cat-file', '--batch'], [...files.keys()].join('\n'));
  let found = 0;
  for (let at = 0; at < out.length;) {
    const end = out.indexOf(10, at);
    const [id, type, size] = out.subarray(at, end).toString().split(' ');
    if (type === 'blob') {
      for (const { kind, id: hit } of find(out.subarray(end + 1, end + 1 + Number(size)))) {
        const known = KNOWN[hit];
        if (!known) found += 1;
        console.log(`${known ? 'known  ' : 'SECRET '} ${kind} [${hit}] in ${files.get(id)}${known ? `\n         ${known}` : ''}`);
      }
    }
    at = end + 1 + Number(size) + 1;
  }
  console.log(`${files.size} files${history ? ' of the whole history' : ''}: ${found} new secret(s)`);
  process.exit(found ? 1 : 0);
};

if (require.main === module) main();
module.exports = { find };
