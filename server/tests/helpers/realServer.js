// The real server.js on a throwaway local MongoDB, for the API tests
// (realTestApp.js) and the browser tests (e2e/). Only the SMTP transport is
// replaced.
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
const database = `phase0_${(process.env.TEST_DB || path.basename(process.argv[1] || 'x')).replace(/\W/g, '_')}${process.env.TEST_RUN || ''}`;
const uri = `mongodb://127.0.0.1:${target[2]}/${database}?directConnection=true`;
for (const k of Object.keys(process.env)) if (/^(MONGO|EMAIL|STRIPE|CRON|CORS|ALLOW|JWT|VERCEL|INTEGRATIONS|PUBLIC_URL|ADMIN_URL|WORKER|ANTHROPIC)/.test(k)) delete process.env[k];
Object.assign(process.env, { MONGO_URI: uri, JWT_SECRET: 'integration-only-secret', NODE_ENV: 'test', EMAIL_USER: 'sender@example.test', EMAIL_PASS: 'unused',
  INTEGRATIONS_KEY: Buffer.alloc(32, 7).toString('base64'), PUBLIC_URL: 'http://shop.example.test', ADMIN_URL: 'http://shop.example.test/admin', CRON_SECRET: 'cron-only-secret' });
// Nor does anything come from the .env of whoever runs the tests.
require('dotenv').config = () => ({ parsed: {} });
if (!process.env.TEST_VERBOSE) { console.log = () => {}; console.error = () => {}; console.warn = () => {}; }

const mail = { working: true };
const outbox = [];
const nodemailer = require('nodemailer');
nodemailer.createTransport = () => ({
  verify: async () => { if (!mail.working) throw new Error('smtp down'); },
  sendMail: async (m) => { if (!mail.working) throw new Error('smtp down'); outbox.push({ to: m.to, subject: m.subject, html: m.html, code: (/>\s*(\d{6})\s*</.exec(m.html) || [])[1] }); return { messageId: 'test' }; },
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
// The browser tests empty the collections themselves and keep the indexes,
// which take long to build.
const start = async ({ drop = true } = {}) => {
  await require('../../config/db')();
  if (mongoose.connection.host !== '127.0.0.1' || mongoose.connection.port !== Number(target[2])
    || mongoose.connection.name !== database) throw new Error('not the test database');
  if (drop) await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}`;
};
const stop = async () => { server.closeAllConnections(); server.close(); await mongoose.disconnect(); };

module.exports = { address: () => server.address(), start, stop, app: require('../../server'), mail, outbox, disconnected, blocked, mongoose, User, Staff, OTP };
