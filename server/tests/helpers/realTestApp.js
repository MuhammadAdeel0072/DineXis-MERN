// Used by testApp.js when TEST_MONGO_URI is set: the same interface, but over
// HTTP against the real server.js with real MongoDB, bcrypt, JWT, rate limits
// and Socket.IO. Only the SMTP transport is replaced.
//
// SAFETY: the test database is DROPPED at the start. Only a MongoDB on this
// computer is accepted, only databases named phase0_* are used, and every
// connection that would leave this computer is refused.
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', undefined]);
const blocked = [];
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const o = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = o && typeof o === 'object' ? o.host : args[1];
  if (!(o && o.path) && !LOCAL.has(host)) { blocked.push(host); throw new Error('External connection blocked: ' + host); }
  return connect.apply(this, args);
};
const target = /^mongodb:\/\/(127\.0\.0\.1|localhost):(\d+)\/?$/.exec(process.env.TEST_MONGO_URI);
if (!target) throw new Error('TEST_MONGO_URI must look like mongodb://127.0.0.1:27117 (this computer, no database name)');
const database = `phase0_${path.basename(process.argv[1] || 'x').replace(/\W/g, '_')}${process.env.TEST_RUN || ''}`;
const uri = `mongodb://127.0.0.1:${target[2]}/${database}?directConnection=true`;
for (const k of Object.keys(process.env)) if (/^(MONGO|EMAIL|STRIPE|CRON|CORS|ALLOW|JWT|VERCEL)/.test(k)) delete process.env[k];
Object.assign(process.env, { MONGO_URI: uri, JWT_SECRET: 'integration-only-secret', NODE_ENV: 'test', EMAIL_USER: 'sender@example.test', EMAIL_PASS: 'unused' });
console.log = () => {}; console.error = () => {}; console.warn = () => {};

const mail = { working: true };
const outbox = [];
const nodemailer = require('nodemailer');
nodemailer.createTransport = () => ({
  verify: async () => { if (!mail.working) throw new Error('smtp down'); },
  sendMail: async (m) => { outbox.push({ to: m.to, code: (/>\s*(\d{6})\s*</.exec(m.html) || [])[1] }); return { messageId: 'test' }; },
});
const disconnected = [];
const sockets = require('../../services/socketService');
const realDisconnect = sockets.disconnectUser;
sockets.disconnectUser = (id) => { disconnected.push(String(id)); realDisconnect(id); };

let server;
const create = http.createServer;
http.createServer = (...a) => (server = create(...a));
require('../../server');
http.createServer = create;
const mongoose = require('mongoose');
const User = require('../../models/User');
const Staff = require('../../models/Staff');
const OTP = require('../../models/OTP');
let base;
let ip = 0;
const ready = (async () => {
  await require('../../config/db')();
  if (mongoose.connection.host !== '127.0.0.1' || mongoose.connection.port !== Number(target[2])
    || mongoose.connection.name !== database) throw new Error('not the test database');
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
})();
const reset = async () => {
  await ready; ip += 1; mail.working = true; outbox.length = 0; disconnected.length = 0;
  for (const m of Object.values(mongoose.models)) await m.collection.deleteMany({});
};
const request = async (method, url, { token, body } = {}) => {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json', connection: 'close', 'x-forwarded-for': `10.0.${ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const text = await res.text();
let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, body: data };
};
const login = (email, password) => request('POST', '/api/auth/login', { body: { email, password } });
const latestCode = (email) => outbox.filter((m) => m.to === email).at(-1)?.code;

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
after(async () => { server.closeAllConnections(); server.close(); await mongoose.disconnect(); setTimeout(() => process.exit(), 300).unref(); });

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
