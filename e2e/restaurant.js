// The test fixture: a real server with an empty database for each worker, the
// built apps, and people who sign in through the real screens.
const base = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// The headers a live site sends, so that the tests also prove them.
const CONF = fs.readFileSync(path.join(__dirname, '../ops/web/security-headers.conf'), 'utf8');
const HEADERS = Object.fromEntries([...CONF.matchAll(/^add_header (\S+) "(.*)" always;$/gm)].map(([, name, value]) => [name, value]));

// The same paths as vercel.json.
const site = (name, app) => {
  const root = path.join(__dirname, '.sites', name);
  if (!fs.existsSync(root)) throw new Error('Build the apps first: npm run build');
  return (req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url.startsWith('/api/')) return app(req, res);
    let file = path.join(root, url);
    if (!file.startsWith(root)) return res.writeHead(400).end();
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const panel = /^\/(admin|chef|rider)(\/|$)/.exec(url)?.[1] || '';
      file = path.join(root, panel, 'index.html');
    }
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    return fs.createReadStream(file).pipe(res);
  };
};
const listen = (server) => new Promise((r) => { server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)); });

const HOME = { admin: '/admin', manager: '/admin', cashier: '/admin', waiter: '/admin', chef: '/chef', rider: '/rider' };
let visitor = 0;

const test = base.test.extend({
  stack: [async ({}, use, info) => {
    process.env.TEST_DB = `browser_${info.parallelIndex}`;
    const create = http.createServer;
    let app; // server.js asks for its server while it loads
    http.createServer = (handler) => { app = handler; return create((req, res) => site('live', app)(req, res)); };
    const real = require('../server/tests/helpers/realServer');
    http.createServer = create;
    const live = await real.start({ drop: false });
    const second = create(site('polling', app));
    const polling = await listen(second);
    await use({ ...real, live, polling });
    second.closeAllConnections(); second.close();
    await real.stop();
  }, { scope: 'worker' }],

  // An empty restaurant with one dish and one of each kind of staff.
  place: async ({ stack, browser }, use, info) => {
    const { mongoose, User } = stack;
    for (const m of Object.values(mongoose.models)) await m.collection.deleteMany({});
    stack.outbox.length = 0;
    // Tests write to the database directly, which the menu copy cannot notice.
    const { clearMenuCache } = require('../server/services/cacheService');
    clearMenuCache();
    const db = (name) => mongoose.model(name);
    const place = { stack, db, clearMenuCache, people: {} };
    let phone = 0;
    place.hire = async (role, firstName = role) => {
      const email = `${firstName}@example.test`;
      phone += 1;
      const user = await User.create({ firstName, email, password: 'right-password', role, phoneNumber: `0300${String(phone).padStart(7, '0')}` });
      place.people[firstName] = { id: String(user._id), email, role, firstName };
      return place.people[firstName];
    };
    for (const role of ['admin', 'manager', 'cashier', 'chef', 'rider']) await place.hire(role);
    place.dish = (fields = {}) => db('Product').create({ name: 'Karahi', image: '/karahi.png', description: 'Slow cooked', category: 'Main', price: 500, ...fields });
    await db('Category').create({ name: 'Main' });
    place.karahi = await place.dish();

    const contexts = [];
    const problems = [];
    place.problems = problems;
    // A separate browser per person, each with an address of its own.
    place.visit = async ({ url = stack.live, ...options } = {}) => {
      visitor += 1;
      const context = await browser.newContext({
        baseURL: url, extraHTTPHeaders: { 'x-forwarded-for': `10.${info.workerIndex % 250}.${visitor >> 8}.${visitor & 255}` }, ...options,
      });
      contexts.push(context);
      // Pictures, fonts and map services on the internet are not under test.
      await context.route((u) => u.hostname !== '127.0.0.1', (route) => (route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/png', body: PIXEL }) : route.abort()));
      const page = await context.newPage();
      page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) problems.push(`${page.url()}: ${message.text()}`); });
      page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));
      page.on('response', (res) => { if (res.status() >= 500 && !page.expectServerErrors) problems.push(`${res.status()} ${res.request().method()} ${res.url()}`); });
      return page;
    };
    place.signIn = async (name, options) => {
      const person = place.people[name];
      const page = await place.visit(options);
      await page.goto(`${HOME[person.role]}/login`);
      await page.getByLabel(/^Email/).fill(person.email);
      await page.getByLabel(/^Password/).fill('right-password');
      await page.getByRole('button', { name: /sign in|log ?in|enter|access|start|launch|open/i }).last().click();
      await base.expect(page).not.toHaveURL(/login/);
      return page;
    };
    place.customer = async (name = 'customer', options) => {
      const page = await place.visit(options);
      return place.enter(page, name);
    };
    place.enter = async (page, name) => {
      const email = `${name}@example.test`;
      await page.goto('/signin');
      await page.getByLabel('Email').fill(email);
      await page.getByRole('button', { name: 'Send code' }).click();
      await base.expect(page.getByLabel('Digit 1 of 6')).toBeVisible();
      const code = stack.outbox.filter((m) => m.to === email && m.code).at(-1).code;
      for (let i = 0; i < 6; i += 1) await page.getByLabel(`Digit ${i + 1} of 6`).fill(code[i]);
      await base.expect(page).not.toHaveURL(/signin/);
      return page;
    };
    // Puts a dish in the basket and goes through the checkout.
    place.buy = async (page, { dish = place.karahi, qty = 1, pickup = false, pay = 'Cash', reference, note, area } = {}) => {
      await page.goto(`/menu/${dish._id}`);
      for (let i = 1; i < qty; i += 1) await page.getByRole('button', { name: 'Increase quantity' }).click();
      await page.getByRole('button', { name: /Add to cart/ }).click();
      await page.goto('/checkout');
      if (pickup) await page.getByRole('radio', { name: /^Pickup/ }).check();
      await page.getByLabel('Phone Number').fill('03001112222');
      if (!pickup) await page.getByLabel('Complete Address').fill('House 7, Street 9');
      if (area) await page.getByLabel('Delivery area').selectOption(area);
      if (note) await page.getByLabel(/Note for the restaurant/).fill(note);
      await page.getByRole('button', { name: 'Continue to Payment' }).click();
      await page.getByRole('radio', { name: new RegExp(`^${pay}`) }).check();
      if (reference) await page.getByLabel('Transaction Reference').fill(reference);
      await page.getByRole('button', { name: /Review/ }).click();
      await page.getByRole('button', { name: /^Place order/ }).click();
      await base.expect(page).toHaveURL(/\/order-success\?id=/);
      return place.lastOrder();
    };
    place.lastOrder = () => db('Order').findOne().sort({ _id: -1 }).lean();
    place.order = (order) => db('Order').findById(order._id).lean();
    // For tests about what happens after cooking.
    place.cooked = async (page, fields) => {
      const order = await place.buy(page, fields);
      const chef = await place.token('chef');
      for (const step of ['start', 'ready']) await place.api(chef, 'PUT', `/api/orders/${order._id}/${step}`);
      return order;
    };
    place.token = async (name) => (await place.api(null, 'POST', '/api/auth/login', { email: place.people[name].email, password: 'right-password' })).token;
    place.api = async (token, method, url, body) => {
      const res = await fetch(stack.live + url, {
        method, headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.255.0.1', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body),
      });
      base.expect(res.status, `${method} ${url}`).toBeLessThan(300);
      return res.json();
    };
    await use(place);
    for (const context of contexts) await context.close();
    base.expect(problems, 'no page crashed and the server never failed').toEqual([]);
  },
});

module.exports = { test, expect: base.expect };
