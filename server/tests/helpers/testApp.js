// Sends requests through the application's real route files, in process.
// With TEST_MONGO_URI set, the same tests run on the real stack instead.
if (process.env.TEST_MONGO_URI) {
  module.exports = require('./realTestApp');
  return;
}

const fs = require('node:fs');
const path = require('node:path');
const fakes = require('./fakeLibraries');

process.env.JWT_SECRET = 'test-only-secret';
process.env.NODE_ENV = 'test';
fakes.install();
// The application logs every login and error; keep test output readable.
console.log = () => {};
console.error = () => {};

const User = require('../../models/User');
const Staff = require('../../models/Staff');
const OTP = require('../../models/OTP');
const { errorHandler } = require('../../middleware/errorHandler');

// Mount points are read from server.js, so a new route file is covered too.
const serverSource = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const mounts = {};
for (const [, url, name] of serverSource.matchAll(/app\.use\('(\/api\/\w+)', (\w+)\)/g)) {
  if (name === 'limter') continue;
  const file = new RegExp(`const ${name} = require\\('\\./(routes/\\w+)'\\)`).exec(serverSource)[1];
  mounts[url] = require(`../../${file}`);
}

const matchPath = (pattern, path) => {
  if (pattern === null) return {};
  const want = pattern.split('/').filter(Boolean);
  const got = path.split('/').filter(Boolean);
  if (want.length !== got.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = got[i];
    else if (want[i] !== got[i]) return null;
  }
  return params;
};

const request = (method, url, { token, body = {} } = {}) => new Promise((resolve, reject) => {
  const mount = Object.keys(mounts).find((prefix) => url === prefix || url.startsWith(`${prefix}/`));
  if (!mount) throw new Error(`No test mount for ${url}`);
  const route = url.slice(mount.length) || '/';
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const req = { method, path: route, body, headers, query: {}, params: {}, ip: '127.0.0.1' };
  const timer = setTimeout(() => reject(new Error(`${method} ${url} never responded`)), 2000);
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(data) { clearTimeout(timer); resolve({ status: this.statusCode, body: data }); return this; },
  };

  const steps = [];
  for (const layer of mounts[mount].layers) {
    const params = matchPath(layer.path, route);
    if (params && (layer.method === null || layer.method === method.toLowerCase())) {
      for (const handler of layer.handlers) steps.push({ handler, params });
    }
  }
  const next = (error) => {
    if (error) return errorHandler(error, req, res, () => {});
    const step = steps.shift();
    if (!step) return res.status(404).json({ error: 'Route not found' });
    req.params = step.params;
    try {
      return Promise.resolve(step.handler(req, res, next)).catch(next);
    } catch (thrown) {
      return next(thrown);
    }
  };
  next();
});

const login = (email, password) => request('POST', '/api/auth/login', { body: { email, password } });

// The newest code emailed to an address: only the mailbox owner can read it.
const latestCode = (email) => fakes.outbox.filter((mail) => mail.to === email).at(-1)?.code;

module.exports = {
  mounts, mail: fakes.mail, disconnected: fakes.disconnected,
  User, Staff, OTP, request, login, latestCode, reset: fakes.reset,
};
