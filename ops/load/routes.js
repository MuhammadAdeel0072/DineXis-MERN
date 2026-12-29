// Asks for every list and figure in turn on the large data set, and shows the
// slowest, and which questions made the database read far more than it gave.
//   node ops/load/routes.js [times]      ONLY=/api/reports: only those
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const server = path.join(__dirname, '../../server');
const need = (name) => require(require.resolve(name, { paths: [server] }));
need('dotenv').config({ path: path.join(__dirname, '../staging/.env'), quiet: true });
const mongoose = need('mongoose');
const API = 'http://127.0.0.1:5500';
const TIMES = Number(process.argv[2]) || 3;
const LIMIT = 10000; // ms for one answer
const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const month = `startDate=${day(30)}&endDate=${day(0)}`;

const main = async () => {
  await mongoose.connect(`mongodb://root:${process.env.DB_ROOT_PASSWORD}@127.0.0.1:27317/dinexis?authSource=admin&directConnection=true`);
  const { db } = mongoose.connection;
  const users = db.collection('users');
  const { signToken } = need('./services/session');
  const token = async (filter) => signToken(await users.findOne(filter));
  const customer = await db.collection('orders').aggregate([{ $match: { user: { $exists: true } } }, { $group: { _id: '$user', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }]).next();
  const who = { admin: await token({ role: 'admin' }), chef: await token({ role: 'chef' }), rider: await token({ role: 'rider' }), customer: await token({ _id: customer._id }) };
  const order = await db.collection('orders').findOne({ status: 'DELIVERED' }, { sort: { _id: -1 } });
  const urls = [
    ...['/api/admin/stats', '/api/users?page=1', '/api/users?search=Number19999', '/api/orders?page=1&limit=20', '/api/orders?page=400&limit=20', '/api/orders?page=1&search=L150000', '/api/orders?page=1&status=new,kitchen', '/api/orders?type=pickup&page=1', '/api/orders?type=collect&status=new,kitchen,ready&limit=50', '/api/orders', `/api/orders/${order._id}`,
      '/api/payments?page=1&limit=20', '/api/payments?page=1&status=pending', '/api/audit?page=1', '/api/inventory', '/api/inventory/movements', '/api/stock/movements', '/api/stock/ingredients', '/api/stock/recipes', `/api/stock/report?${month}`, `/api/finance/days/${day(0)}`, `/api/finance/trend?from=${day(30)}&to=${day(0)}`, '/api/finance/closings', `/api/finance/profit?${month}`, '/api/shifts', '/api/delivery/settlements', '/api/delivery/riders', '/api/tables', '/api/subscriptions/admin/all', '/api/staff?limit=500', '/api/staff/dashboard/stats', '/api/expenses',
      '/api/analytics/dashboard', ...['overview', 'sales', 'bills', 'menu', 'service', 'guests', 'costs'].map((name) => `/api/analytics/${name}?period=custom&from=${day(30)}&to=${day(0)}`), `/api/reports/sales?${month}`, '/api/reports/sales', '/api/reports/staff', `/api/reports/staff?${month}`, '/api/reports/inventory', '/api/reports/finance', '/api/reports/daily-closing', '/api/finance/profit', `/api/analytics/overview?period=custom&from=${day(70)}&to=${day(0)}`, `/api/analytics/overview?period=custom&from=${day(360)}&to=${day(0)}`, '/api/loyalty/program', '/api/integrations'].map((url) => ['admin', url]),
    ...['/api/chef/orders', '/api/chef/ready-orders', '/api/chef/stats'].map((url) => ['chef', url]),
    ...['/api/rider/available', '/api/rider/my-orders', '/api/rider/stats', '/api/rider/cash'].map((url) => ['rider', url]),
    ...['/api/products', '/api/orders/myorders?limit=10', '/api/orders/user-history', '/api/recommendations', '/api/notifications', '/api/loyalty/me', '/api/auth/profile'].map((url) => ['customer', url]),
    ...process.argv.slice(3).map((url) => ['admin', url]),
  ];
  await db.command({ profile: 0 }); await db.collection('system.profile').drop().catch(() => {});
  await db.command({ profile: 1, slowms: 20 });
  const rows = [];
  const back = async () => { execFileSync('docker', ['restart', '-t', '2', 'dinexis-staging-api-1', 'dinexis-staging-reports-1'], { stdio: 'ignore' }); while (!(await fetch(`${API}/api/ready`).catch(() => null))?.ok) await new Promise((r) => { setTimeout(r, 500); }); };
  for (const [role, url] of urls.filter(([, u]) => u.includes(process.env.ONLY || ''))) {
    const list = []; let status; let kb;
    for (let i = 0; i < TIMES; i += 1) {
      const from = performance.now();
      const res = await fetch(API + url, { headers: { authorization: `Bearer ${who[role]}` }, signal: AbortSignal.timeout(LIMIT) }).catch((error) => ({ status: error.name === 'TimeoutError' ? 'too slow' : 'API GONE', text: () => '' }));
      const text = await Promise.resolve(res.text()).catch(() => ''); kb = Math.round(text.length / 1024); status = res.status; list.push(performance.now() - from);
      if (status !== 200 && status !== 400) { await back(); break; } // it may still be at work on that, or have fallen over
    }
    rows.push({ role, url: url.slice(0, 60), status, kb, first: Math.round(list[0]), best: Math.round(Math.min(...list)) });
    if (status !== 200 || Math.min(...list) > 500) console.log(status, Math.round(Math.min(...list)), 'ms', kb, 'KB', role, url);
  }
  await db.command({ profile: 0 });
  console.table(rows.sort((a, b) => b.best - a.best).filter((r) => r.best > 60 || r.status !== 200).slice(0, 40));
  const slow = await db.collection('system.profile').find({ ns: /^dinexis\./, millis: { $gt: 20 } }).toArray();
  const seen = new Map();
  for (const p of slow) {
    const key = `${p.ns.slice(8)} ${p.command?.aggregate ? 'aggregate' : p.op} ${p.planSummary || ''} ${JSON.stringify(p.command?.filter || p.command?.query || p.command?.pipeline?.[0] || {}).replace(/"\d{4}-[^"]*"|\d{6,}|"[0-9a-f]{24}"/g, '…').slice(0, 130)}`;
    const old = seen.get(key) || { n: 0, ms: 0 }; seen.set(key, { n: old.n + 1, ms: Math.max(old.ms, p.millis), keys: p.keysExamined, docs: p.docsExamined, gave: p.nreturned });
  }
  for (const [key, v] of [...seen].sort((a, b) => b[1].ms - a[1].ms).slice(0, 30)) console.log(`${String(v.ms).padStart(6)} ms  keys ${v.keys} docs ${v.docs} gave ${v.gave}  ${key}`);
  await mongoose.disconnect();
};
main().catch((error) => { console.error(error.message); process.exit(1); });
