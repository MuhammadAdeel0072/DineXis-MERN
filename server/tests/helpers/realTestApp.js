// Used by testApp.js when TEST_MONGO_URI is set: the same interface, but over
// HTTP against the real server.js with real MongoDB, bcrypt, JWT, rate limits
// and Socket.IO. Only the SMTP transport is replaced.
const path = require('node:path');
const { start, stop, mail, outbox, disconnected, blocked, mongoose, User, Staff, OTP } = require('./realServer');

let base;
let ip = 0;
const ready = start().then((url) => { base = url; });
const reset = async () => {
  await ready; ip += 1; mail.working = true; outbox.length = 0; disconnected.length = 0;
  await Promise.all(Object.values(mongoose.models).map((m) => m.collection.deleteMany({})));
};
const request = async (method, url, { token, body, headers } = {}) => {
  const res = await fetch(base + url, { redirect: 'manual', // to a provider: only seen, not followed
    method, headers: { ...(body !== null && { 'content-type': 'application/json' }), connection: 'close', 'x-forwarded-for': `10.0.${ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: method === 'GET' || body === null ? undefined : JSON.stringify(body || {}), // null: no body at all
  });
  const text = await res.text();
let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, body: data };
};
const login = (email, password) => request('POST', '/api/auth/login', { body: { email, password } });
const latestCode = (email) => outbox.filter((m) => m.to === email && m.code).at(-1)?.code;

const fs = require('node:fs');
const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const mounts = {};
for (const [, url, name] of src.matchAll(/app\.use\('(\/api\/\w+)', (\w+)\)/g)) {
  if (name === 'limter') continue;
  const router = require('../../' + new RegExp(`const ${name} = require\\('\\./(routes/\\w+)'\\)`).exec(src)[1]);
  mounts[url] = { layers: router.stack.flatMap((l) => (l.route
    ? Object.keys(l.route.methods).map((method) => ({ method, path: l.route.path, handlers: l.route.stack.filter((s) => !s.method || s.method === method).map((s) => s.handle) }))
    : [{ method: null, path: null, handlers: [l.handle] }])) };
}
const { after } = require('node:test');
after(async () => { await stop(); setTimeout(() => process.exit(), 300).unref(); });

// Minimal Socket.IO client on Node's WebSocket (no client package is installed).
const socket = (token) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
  const c = { events: [], payloads: [], closed: false, close: () => ws.close() };
  const t = setTimeout(() => reject(new Error('socket timeout')), 4000);
  ws.onmessage = ({ data }) => {
    if (data[0] === '0') ws.send('40' + (token ? JSON.stringify({ token }) : ''));
    else if (data === '2') ws.send('3');
    else if (data.startsWith('40')) { clearTimeout(t); c.ok = true; resolve(c); }
    else if (data.startsWith('44')) { clearTimeout(t); c.ok = false; ws.close(); resolve(c); }
    else if (data.startsWith('42')) { const [name, payload] = JSON.parse(data.slice(2)); c.events.push(name); c.payloads.push({ name, payload }); }
    else if (data.startsWith('41')) c.closed = true;
  };
  ws.onclose = () => { c.closed = true; }; ws.onerror = () => {};
});
module.exports = { mounts, mail, disconnected, blocked, User, Staff, OTP, request, login, latestCode, reset, socket, mongoose, outbox };
