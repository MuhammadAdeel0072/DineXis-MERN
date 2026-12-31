// npm test: every backend test, first without a database, then on a real one.
//   TEST_MONGO_URI=mongodb://127.0.0.1:27117 npm test
//   npm run test:unit      only the tests that need no database
//
// The database must be a replica set started with ttlMonitorSleepSecs=1 (see
// scripts/start-test-mongo.sh). A run fails when that database is missing or
// when any test was skipped, so a green result always means everything ran.
const { run } = require('node:test');
const { spec } = require('node:test/reporters');
const fs = require('node:fs');
const path = require('node:path');

const NO_DATABASE = ['auth-security', 'staff-access', 'money-rules', 'order-rules', 'insight-rules', 'fiscal-rules', 'backup-files', 'health'];
const PURE = ['money-rules', 'order-rules', 'insight-rules', 'fiscal-rules', 'backup-files', 'health']; // the same with or without one
// Checked without a database, where every message can be inspected.
const COVERED_ELSEWHERE = ['Live connections'];

const uri = process.env.TEST_MONGO_URI;
const unitOnly = process.argv.includes('--unit');
const all = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).map((f) => f.replace('.test.js', ''));

const pass = (title, names, mayBeSkipped = []) => new Promise((resolve) => {
  const files = names.map((name) => path.join(__dirname, `${name}.test.js`));
  const ran = new Map(files.map((file) => [file, 0]));
  const problems = [];
  let passed = 0;
  process.stdout.write(`\n=== ${title} ===\n`);
  const events = run({ files, concurrency: 4, timeout: 10 * 60 * 1000 });
  const isTest = (data) => data.details?.type !== 'suite' && !ran.has(path.resolve(data.name));
  events.on('test:pass', (data) => {
    if (data.skip !== undefined || data.todo !== undefined) {
      if (!mayBeSkipped.includes(data.name)) problems.push(`skipped: ${data.name} (${path.basename(data.file || '')})`);
    } else if (isTest(data)) {
      passed += 1;
      if (ran.has(data.file)) ran.set(data.file, ran.get(data.file) + 1);
    }
  });
  events.on('test:fail', (data) => { problems.push(`failed: ${data.name} (${path.basename(data.file || '')})`); });
  events.compose(spec).on('end', () => {
    for (const [file, count] of ran) if (!count) problems.push(`no test ran in ${path.basename(file)}`);
    resolve({ title, passed, problems });
  }).pipe(process.stdout, { end: false });
});

const main = async () => {
  if (!unitOnly && !uri) {
    console.error('TEST_MONGO_URI is not set, so the tests that need MongoDB cannot run.\n'
      + 'Start a throwaway database (scripts/start-test-mongo.sh) and set\n'
      + 'TEST_MONGO_URI=mongodb://127.0.0.1:27117, or run "npm run test:unit" for the rest.');
    process.exit(1);
  }
  delete process.env.TEST_MONGO_URI;
  const results = [await pass('Without a database', NO_DATABASE)];
  if (!unitOnly) {
    process.env.TEST_MONGO_URI = uri;
    results.push(await pass('Real server, real MongoDB', all.filter((name) => !PURE.includes(name)), COVERED_ELSEWHERE));
  }
  for (const { title, passed, problems } of results) {
    console.log(`\n${title}: ${passed} passed, ${problems.length} problem(s)`);
    for (const problem of problems) console.log(`  ${problem}`);
  }
  process.exit(results.some((r) => r.problems.length) ? 1 : 0);
};

main();
