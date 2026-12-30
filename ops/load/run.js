// A busy evening against the staging copy, and whether anything was lost or
// counted twice.   node ops/load/run.js <minutes> <orders per minute> [customers] [name]
// Staff devices do what the screens do: they load again after each live message
// and every 30 seconds. The kitchen counts an order as seen when its own list,
// loaded after the live message, holds it.
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const server = path.join(__dirname, '../../server');
const need = (name) => require(require.resolve(name, { paths: [server] }));
const dotenv = need('dotenv');
dotenv.config({ path: path.join(__dirname, '../staging/.env'), quiet: true });
const mongoose = need('mongoose');

const [MINUTES = 1, PER_MINUTE = 10, CUSTOMERS = 200] = process.argv.slice(2, 5).map(Number);
const NAME = process.argv[5] || 'load';
const API = 'http://127.0.0.1:5500';
const URI = `mongodb://dinexis:${process.env.DB_PASSWORD}@127.0.0.1:27317/dinexis?authSource=dinexis&directConnection=true`;
const PASSWORD = 'load-test-only-1';
const STAFF = [['admin', 1], ['manager', 2], ['cashier', 4], ['waiter', 5], ['chef', 4], ['rider', 4]];

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const times = new Map(); // route -> ms
const failures = [];
let finished = false;

const call = async (who, method, route, { id = '', query = '', body, allow = [] } = {}) => {
  const from = performance.now();
  let status = 0; let data; let bytes = 0;
  try {
    const res = await fetch(`${API}${route.replace(':id', id)}${query}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': who.address, ...(who.token && { authorization: `Bearer ${who.token}` }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    status = res.status; const text = await res.text(); bytes = text.length;
    try { data = JSON.parse(text); } catch { data = text; }
  } catch (error) { data = { message: error.message }; }
  const ms = performance.now() - from;
  const key = `${method} ${route}`;
  if (!times.has(key)) times.set(key, []);
  times.get(key).push({ ms, bytes });
  const ok = (status >= 200 && status < 300) || allow.includes(status);
  if (!ok) failures.push({ key, status, message: String(data?.message || '').slice(0, 120) });
  return { ok, status, data };
};

const listen = (who, on) => {
  let ws; let timer;
  const open = () => {
    ws = new WebSocket(`${API.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
    ws.onmessage = ({ data }) => {
      if (data[0] === '0') ws.send(`40${JSON.stringify({ token: who.token })}`);
      else if (data === '2') ws.send('3');
      else if (data.startsWith('42')) { const [name, payload] = JSON.parse(data.slice(2)); on(name, payload); }
    };
    ws.onclose = () => { if (!finished) timer = setTimeout(open, 1000); };
    ws.onerror = () => {};
  };
  open();
  return () => { clearTimeout(timer); ws.close(); };
};

const placed = new Map(); // order id -> { at, seen }
const SCREENS = {
  admin: [['/api/orders', '?page=1&limit=20'], ['/api/admin/stats', '']],
  manager: [['/api/orders', '?page=1&limit=20']],
  cashier: [['/api/orders', '?type=collect&status=new,kitchen,ready&limit=50'], ['/api/products', '']],
  waiter: [['/api/tables', '']],
  chef: [['/api/chef/orders', '']],
  rider: [['/api/rider/my-orders', '']],
};
// As src/utils/spaced.js in the staff apps.
const spaced = (load, gap) => { let last = 0; let timer = null; const run = () => { timer = null; last = Date.now(); load(); }; const ask = () => { if (timer !== null) return; const wait = last + gap - Date.now(); if (wait <= 0) run(); else timer = setTimeout(run, wait); }; ask.stop = () => clearTimeout(timer); return ask; };
const NEW = new Set(['newOrder', 'NEW_ORDER']); const STEPS = new Set(['orderUpdate', 'orderDispatchReady']);

const device = (who) => {
  const load = async () => {
    const [route, query] = SCREENS[who.role][0];
    const { data } = await call(who, 'GET', route, { query });
    if (who.role === 'chef' && Array.isArray(data)) for (const order of data) { const mine = placed.get(order._id); if (mine && !mine.seen) mine.seen = Date.now() - mine.at; }
  };
  const steps = spaced(load, who.role === 'chef' ? 3000 : 2000); const fresh = who.role === 'chef' ? spaced(load, 500) : steps;
  const close = listen(who, (name) => { if (NEW.has(name)) fresh(); else if (STEPS.has(name)) steps(); });
  const poll = (async () => {
    await sleep(Math.random() * 5000);
    for (const [route, query] of SCREENS[who.role]) await call(who, 'GET', route, { query });
    while (!finished) { await sleep(30000); if (!finished) await load(); }
  })();
  return { close: () => { steps.stop(); fresh.stop(); close(); }, poll };
};

const browse = async (who, products) => {
  await sleep(Math.random() * 20000);
  while (!finished) {
    await call(who, 'GET', '/api/products');
    await call(who, 'GET', '/api/products/:id', { id: pick(products)._id });
    const next = pick(['/api/orders/myorders', '/api/notifications', '/api/deals', '/api/auth/profile']);
    await call(who, 'GET', next, { query: next.endsWith('myorders') ? pick(['?state=active&limit=50', '?state=finished&limit=10']) : '' }); // as the app asks
    for (let waited = 0; waited < 20000 + Math.random() * 20000 && !finished; waited += 500) await sleep(500);
  }
};

// The owner reads the heaviest pages while the restaurant is busy.
const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const readReports = async (who) => {
  if (process.env.REPORTS === 'no') return; // to see what they cost the others
  while (!finished) {
    await call(who, 'GET', '/api/analytics/overview', { query: `?period=custom&from=${day(30)}&to=${day(0)}` });
    await call(who, 'GET', '/api/reports/sales', { query: `?startDate=${day(30)}&endDate=${day(0)}` });
    for (let waited = 0; waited < 45000 && !finished; waited += 500) await sleep(500);
  }
};
const isReport = (key) => /analytics|reports/.test(key);

const order = async (who, products, staff, n) => {
  const orderItems = Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => ({ product: pick(products)._id, qty: 1 + Math.floor(Math.random() * 2) }));
  const requestId = `${NAME}-${process.pid}-${n}-${Date.now()}`;
  const body = { orderItems, requestId, orderType: 'delivery', paymentMethod: 'cod', shippingAddress: { fullName: 'Load Test', phoneNumber: '03210000000', address: 'House 1', city: 'Lahore' } };
  await call(who, 'POST', '/api/orders/quote', { body });
  const at = Date.now();
  // One in five taps twice, or loses the reply and sends it again.
  const sends = [call(who, 'POST', '/api/orders', { body })];
  if (n % 5 === 0) sends.push(call(who, 'POST', '/api/orders', { body }));
  const [first, second] = await Promise.all(sends);
  const made = first.data?._id;
  if (!first.ok || (second && second.data?._id !== made)) { failures.push({ key: 'one order from two taps', status: first.status, message: JSON.stringify([made, second?.data?._id]) }); return; }
  placed.set(made, { at });
  // The restaurant's side: cook it, and a rider delivers and takes the cash.
  const step = (person, method, route, extra) => call(person, method, route, { id: made, ...extra });
  await sleep(1500);
  const chef = pick(staff.chef); const manager = pick(staff.manager); const rider = pick(staff.rider);
  if (!(await step(manager, 'PUT', '/api/orders/:id/status', { body: { status: 'RECEIVED' }, allow: [400, 409] })).status) return;
  await step(chef, 'PUT', '/api/orders/:id/start');
  await sleep(4000);
  await step(chef, 'PUT', '/api/orders/:id/ready');
  await step(manager, 'PUT', '/api/orders/:id/rider', { body: { riderId: rider.id } });
  for (const [name, wait] of [['accept', 1000], ['pickup', 3000], ['arrived', 500], ['collect-cash', 500], ['delivered', 0]]) { await step(rider, 'POST', `/api/rider/${name}/:id`, { body: name === 'collect-cash' ? { cashCollected: true } : {} }); await sleep(wait); }
};

const stats = [];
const watchContainers = async () => {
  while (!finished) {
    await new Promise((resolve) => { execFile('docker', ['stats', '--no-stream', '--format', '{{.Name}};{{.CPUPerc}};{{.MemUsage}}', 'dinexis-staging-api-1', 'dinexis-staging-db-1', 'dinexis-staging-reports-1'], (error, out) => { if (!error) stats.push(...out.trim().split('\n').map((line) => { const [name, cpu, mem] = line.split(';'); const [, n, unit] = /([\d.]+)(\w+)/.exec(mem); return { name: name.split('-')[2], cpu: parseFloat(cpu), mb: unit === 'GiB' ? n * 1024 : Number(n), at: Date.now() }; })); resolve(); }); });
    for (let i = 0; i < 10 && !finished; i += 1) await sleep(Math.min(1000, MINUTES * 600));
  }
};

const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] ?? 0;

const consistency = async (since) => {
  const db = mongoose.connection.db; const wrong = [];
  const ids = [...placed.keys()].map((id) => new mongoose.Types.ObjectId(id));
  const count = await db.collection('orders').countDocuments({ requestKey: { $regex: `${NAME}-${process.pid}-` } });
  if (count !== ids.length) wrong.push(`${ids.length} orders were confirmed, ${count} are in the database`);
  const twice = async (collection, match, by, text) => { const found = await db.collection(collection).aggregate([{ $match: match }, { $group: { _id: by, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray(); if (found.length) wrong.push(`${found.length} ${text}`); };
  await twice('orders', { createdAt: { $gte: since } }, '$requestKey', 'orders made twice');
  await twice('orders', { createdAt: { $gte: since } }, '$orderNumber', 'order numbers used twice');
  await twice('payments', { order: { $in: ids }, live: true }, { order: '$order', part: '$part' }, 'payments made twice');
  await twice('ingredientmovements', { order: { $in: ids } }, { order: '$order', ingredient: '$ingredient', type: '$type', batch: '$batch' }, 'stock movements made twice');
  const paid = await db.collection('orders').aggregate([{ $match: { _id: { $in: ids }, status: 'DELIVERED' } }, { $lookup: { from: 'payments', localField: '_id', foreignField: 'order', as: 'p' } }, { $project: { ok: { $and: [{ $eq: ['$isPaid', true] }, { $eq: [{ $size: '$p' }, 1] }, { $eq: [{ $sum: '$p.amount' }, '$totalPrice'] }] } } }, { $group: { _id: '$ok', n: { $sum: 1 } } }]).toArray();
  if (paid.some((g) => !g._id)) wrong.push(`${paid.find((g) => !g._id).n} delivered orders without exactly one payment of their total`);
  // What the recipes say those orders took, against what was taken.
  const orders = await db.collection('orders').find({ _id: { $in: ids } }).project({ orderItems: 1 }).toArray();
  const uses = new Map((await db.collection('dishuses').find({ _id: { $in: orders.flatMap((o) => o.orderItems.map((i) => i.ingredientUse).filter(Boolean)) } }).toArray()).map((u) => [String(u._id), u]));
  const expected = orders.flatMap((o) => o.orderItems).reduce((sum, item) => sum + (uses.get(String(item.ingredientUse))?.lines || []).reduce((s, l) => s + l.quantity * item.qty, 0), 0);
  const [{ taken = 0 } = {}] = await db.collection('ingredientmovements').aggregate([{ $match: { order: { $in: ids }, type: 'used' } }, { $group: { _id: null, taken: { $sum: '$quantity' } } }]).toArray();
  if (!expected || expected !== taken) wrong.push(`the recipes say ${expected} g, ${taken} g was taken`);
  return { wrong, orders: ids.length, stock: taken, delivered: paid.reduce((sum, g) => sum + g.n, 0) };
};

const main = async () => {
  await mongoose.connect(URI);
  const { signToken } = need('./services/session');
  const people = mongoose.connection.collection('users');
  const products = await (await fetch(`${API}/api/products`)).json();
  const staff = {};
  for (const [role, count] of STAFF) {
    staff[role] = await Promise.all(Array.from({ length: count }, async (_, i) => {
      // One address for the whole restaurant, as behind one router.
      const who = { role, address: '203.0.113.10' };
      const { data, ok } = await call(who, 'POST', '/api/auth/login', { body: { email: `${role}${i + 1}@load.test`, password: PASSWORD } });
      if (!ok) throw new Error(`${role} could not sign in: ${data.message}`);
      return { ...who, token: data.token, id: data._id || data.user?._id };
    }));
  }
  const customers = (await people.find({ role: 'customer' }).limit(CUSTOMERS).toArray()).map((user, i) => ({ role: 'customer', address: `198.51.${100 + (i >> 8)}.${i & 255}`, token: signToken(user) }));
  const since = new Date();
  const watching = watchContainers();
  const devices = Object.values(staff).flat().map(device);
  const browsing = customers.map((who) => browse(who, products));
  const reading = readReports(staff.admin[0]);
  const orders = [];
  const end = Date.now() + MINUTES * 60000;
  for (let n = 1; Date.now() < end; n += 1) { orders.push(order(pick(customers), products, staff, n)); await sleep((60000 / PER_MINUTE) * (0.5 + Math.random())); }
  await Promise.all(orders); await sleep(2000);
  finished = true;
  devices.forEach((d) => d.close());
  await Promise.all([watching, ...devices.map((d) => Promise.race([d.poll, sleep(100)]))]);
  await Promise.race([Promise.all([...browsing, reading]), sleep(35000)]);

  const rows = [...times].map(([key, list]) => ({ key, n: list.length, p50: Math.round(percentile(list.map((t) => t.ms), 0.5)), p95: Math.round(percentile(list.map((t) => t.ms), 0.95)), max: Math.round(percentile(list.map((t) => t.ms), 1)), kb: Math.round(Math.max(...list.map((t) => t.bytes)) / 1024) })).sort((a, b) => b.p95 - a.p95);
  const all = (test) => [...times].filter(([key]) => test(key)).flatMap(([, list]) => list.map((t) => t.ms));
  const reads = all((key) => key.startsWith('GET') && !isReport(key)); const reports = all(isReport); const buys = all((key) => key === 'POST /api/orders');
  const total = [...times.values()].reduce((sum, list) => sum + list.length, 0);
  const seen = [...placed.values()]; const waits = seen.map((o) => o.seen ?? Infinity);
  const checked = await consistency(since);
  const memory = (name) => { const list = stats.filter((s) => s.name === name); const part = Math.max(1, Math.floor(list.length / 5)); const mean = (l) => Math.round(l.reduce((s, x) => s + x.mb, 0) / l.length); return list.length ? { start: mean(list.slice(0, part)), end: mean(list.slice(-part)), most: Math.round(Math.max(...list.map((x) => x.mb))), cpu: Math.round(list.reduce((s, x) => s + x.cpu, 0) / list.length) } : null; };
  const result = {
    name: NAME, minutes: MINUTES, ordersPerMinute: PER_MINUTE, requests: total, orders: checked.orders, delivered: checked.delivered,
    reads95: Math.round(percentile(reads, 0.95)), reportsMost: Math.round(Math.max(0, ...reports)), orders95: Math.round(percentile(buys, 0.95)), kitchen95: Math.round(percentile(waits, 0.95)), kitchenMost: Math.max(...waits),
    failed: failures.length, failedPercent: Number(((failures.length / total) * 100).toFixed(3)), api: memory('api'), db: memory('db'), reports: memory('reports'), wrong: checked.wrong, stockTaken: checked.stock, slowest: rows.slice(0, 12), failures: failures.slice(0, 12),
  };
  result.passed = result.reads95 < 500 && result.orders95 < 1000 && result.kitchen95 < 2000 && result.failedPercent < 0.1 && !checked.wrong.length;
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results', `${NAME}.json`), JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ...result, slowest: undefined, failures: undefined }, null, 1));
  console.table(rows.slice(0, 14)); if (failures.length) console.table(failures.slice(0, 12));
  await mongoose.disconnect();
  process.exit(result.passed ? 0 : 1);
};
main().catch((error) => { console.error(error); process.exit(1); });
