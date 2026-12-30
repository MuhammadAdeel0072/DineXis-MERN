// Every address of the API, tried by everyone. helpers/routeAccess.txt says who
// may use each one; a route that is not in it, or that lets in someone else,
// fails here. After a deliberate change, read the difference and then update it:
//   UPDATE_ROUTE_ACCESS=1 node --test tests/route-access.test.js
if (!process.env.TEST_MONGO_URI) {
  require('node:test').test('route access', { skip: 'TEST_MONGO_URI is not set' }, () => {});
  return;
}
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, person, request, mounts } = require('./helpers/restaurant');

const LIST = path.join(__dirname, 'helpers/routeAccess.txt');
const ROLES = ['customer', 'rider', 'chef', 'waiter', 'cashier', 'manager', 'admin'];
// Not tried here: they end the session that tries them (see auth-security.test.js).
const ENDS_SESSION = ['DELETE /api/auth/delete'];
const NOTHING = 'f'.repeat(24);

const routes = Object.entries(mounts).flatMap(([mount, { layers }]) => layers.filter((l) => l.method)
  .map((l) => `${l.method.toUpperCase()} ${mount}${l.path === '/' ? '' : l.path}`))
  .concat('GET /api/users');
let people;
beforeEach(async () => {
  const place = await open();
  people = { admin: place.admin, chef: place.chef, rider: place.rider, customer: place.customer };
  for (const role of ['waiter', 'cashier', 'manager']) people[role] = await person(role);
});

test('each route lets in exactly the people it is meant for', async () => {
  const found = [];
  const unique = [...new Set(routes)].sort((a, b) => a.split(' ')[1].localeCompare(b.split(' ')[1]) || a.localeCompare(b));
  assert.ok(unique.length > 200);
  // Several at a time: each only asks, with ids that do not exist and no details.
  const next = unique.values();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (const route of next) {
      const [method, url] = route.split(' ');
      const ask = async (token, n) => (await request(method, url.replace(/:\w+/g, NOTHING), { token, headers: { 'x-forwarded-for': `10.77.${unique.indexOf(route) >> 4}.${(unique.indexOf(route) % 16) * 8 + n}` } })).status;
      const refused = (status) => status === 401 || status === 403;
      const anyone = await ask(undefined, 7);
      assert.notEqual(anyone, 429, route);
      const allowed = [];
      if (!refused(anyone)) allowed.push('everyone');
      else if (!ENDS_SESSION.includes(route)) for (const [n, role] of ROLES.entries()) if (!refused(await ask(people[role].token, n))) allowed.push(role);
      found.push(`${route.padEnd(58)} ${ENDS_SESSION.includes(route) ? 'the person themselves' : allowed.join(' ') || 'nobody'}`);
    }
  }));
  found.sort((a, b) => a.split(' ')[1].localeCompare(b.split(' ')[1]) || a.localeCompare(b));
  if (process.env.UPDATE_ROUTE_ACCESS) fs.writeFileSync(LIST, `${found.join('\n')}\n`);
  assert.deepEqual(found, fs.readFileSync(LIST, 'utf8').trim().split(/\r?\n/));
});
