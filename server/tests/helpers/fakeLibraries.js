// In-memory stand-ins for third-party packages, so the real routes, middleware,
// controllers and models can run without node_modules, a database or a network.
// Anything not listed in `libraries` throws instead of loading.
const crypto = require('node:crypto');
const Module = require('node:module');

/* ---------- mongoose ---------- */
const models = new Map();
const outbox = []; // every "email" the app sends: { to, code }
const mail = { working: true };
const disconnected = []; // user ids whose live connections were dropped
let nextId = 1;

class Schema {
  constructor(definition) {
    this.definition = definition;
    this.methods = {};
    this.hooks = [];
    this.paths = {};
  }
  index() {}
  path(name) { return (this.paths[name] ??= {}); }
  pre(event, fn) { this.hooks.push({ event, fn }); }
}
Schema.Types = { ObjectId: 'ObjectId', Mixed: 'Mixed' };

const isField = (spec) => typeof spec !== 'object' || Array.isArray(spec) || spec.type !== undefined;

const applySchema = (definition, input = {}) => {
  const out = {}; // undeclared fields are dropped, as Mongoose strict mode does
  for (const [key, spec] of Object.entries(definition)) {
    let value = input[key];
    if (!isField(spec)) { out[key] = applySchema(spec, value); continue; }
    if (value === undefined && Array.isArray(spec)) value = [];
    if (value === undefined && spec.default !== undefined) {
      value = typeof spec.default === 'function' ? spec.default() : spec.default;
    }
    if (spec.type === Date && typeof value === 'number') value = new Date(value);
    if (typeof value === 'string' && spec.lowercase) value = value.toLowerCase();
    if (typeof value === 'string' && spec.trim) value = value.trim();
    if (value !== undefined) out[key] = value;
  }
  return out;
};

const validate = (definition, row) => {
  for (const [key, spec] of Object.entries(definition)) {
    const value = row[key];
    const missing = value === undefined || value === null || value === '';
    if ((spec.required && missing) || (spec.enum && !missing && !spec.enum.includes(value))) {
      throw Object.assign(new Error(`Invalid value for ${key}`), { name: 'ValidationError' });
    }
  }
};

const operators = {
  $ne: (value, x) => String(value) !== String(x),
  $in: (value, x) => x.some((item) => String(item) === String(value)),
  $gt: (value, x) => value > x,
  $gte: (value, x) => value >= x,
  $lt: (value, x) => value < x,
  $exists: (value, x) => (value !== undefined) === x,
};
const matches = (row, filter) => Object.entries(filter).every(([key, wanted]) => {
  if (key.startsWith('$')) throw new Error(`Test database does not support ${key}`);
  if (wanted && typeof wanted === 'object' && !(wanted instanceof Date)) {
    return Object.entries(wanted).every(([op, x]) => {
      if (!operators[op]) throw new Error(`Test database does not support ${op}`);
      return operators[op](row[key], x);
    });
  }
  if (wanted === null) return row[key] === null || row[key] === undefined;
  return String(row[key]) === String(wanted);
});

class Query {
  constructor(Model, filter, one) {
    Object.assign(this, { Model, filters: [filter], one, hidden: [] });
  }
  where(filter) { this.filters.push(filter); return this; }
  select(fields) {
    this.hidden = fields.split(' ').filter((f) => f.startsWith('-')).map((f) => f.slice(1));
    return this;
  }
  sort() { return this; }
  skip() { return this; }
  limit() { return this; }
  populate() { return this; }
  lean() { return this; }
  run() {
    for (const { event, fn } of this.Model.schema.hooks) {
      if (event instanceof RegExp && event.test(this.one ? 'findOne' : 'find')) fn.call(this);
    }
    const docs = this.Model.rows
      .filter((row) => this.filters.every((filter) => matches(row, filter)))
      .map((row) => new this.Model(row, true));
    for (const doc of docs) for (const field of this.hidden) delete doc[field];
    return this.one ? docs[0] || null : docs;
  }
  then(resolve, reject) { return Promise.resolve().then(() => this.run()).then(resolve, reject); }
}

const model = (name, schema) => {
  class Model {
    constructor(input, stored = false) {
      const row = stored ? structuredClone(input) : applySchema(schema.definition, input);
      Object.assign(this, row);
      // Each query returns its own copy, so only save() changes the database.
      Object.defineProperty(this, 'isNew', { value: !stored, writable: true });
      Object.defineProperty(this, 'loaded', { value: stored ? structuredClone(row) : {}, writable: true });
    }
    isModified(key) {
      if (key === undefined) return Object.keys(schema.definition).some((k) => this.isModified(k));
      return JSON.stringify(this[key]) !== JSON.stringify(this.loaded[key]);
    }
    async validate() { validate(schema.definition, applySchema(schema.definition, this)); }
    async save() {
      for (const { event, fn } of schema.hooks) if (event === 'save') await fn.call(this);
      const row = this._id && Model.rows.find((r) => r._id === this._id);
      const changed = Object.keys({ ...schema.definition }).filter((key) => this.isModified(key));
      const next = applySchema(schema.definition, row || this);
      for (const key of changed) next[key] = this[key];
      const clean = applySchema(schema.definition, next);
      validate(schema.definition, clean);
      for (const [key, spec] of Object.entries(schema.definition)) {
        if (spec.unique && clean[key] !== undefined
            && Model.rows.some((r) => r !== row && r[key] === clean[key])) {
          throw Object.assign(new Error(`E11000 duplicate key: ${name}.${key}`), { code: 11000 });
        }
      }
      if (row) {
        for (const key of Object.keys(schema.definition)) delete row[key];
        Object.assign(row, structuredClone(clean));
      } else {
        this._id = `id-${nextId++}`;
        Model.rows.push({ _id: this._id, ...structuredClone(clean) });
      }
      Object.assign(this, clean);
      this.loaded = structuredClone({ ...clean });
      this.isNew = false;
      return this;
    }
    static find(filter = {}) { return new Query(Model, filter, false); }
    static findOne(filter = {}) { return new Query(Model, filter, true); }
    static findById(id) { return new Query(Model, { _id: id }, true); }
    static create(input) { return new Model(input).save(); }
    static async aggregate(stages) {
      let rows = Model.rows; // find hooks do not apply, as in Mongoose
      for (const stage of stages) {
        if (stage.$match) rows = rows.filter((r) => matches(r, stage.$match));
        else if (stage.$limit) rows = rows.slice(0, stage.$limit);
        else if (!stage.$project) throw new Error(`Test database does not support ${Object.keys(stage)}`);
      }
      return structuredClone(rows);
    }
    static async updateOne(filter, update, { upsert } = {}) {
      const row = Model.rows.find((r) => matches(r, filter));
      if (!row) {
        if (upsert) Model.rows.push({ ...filter, ...update.$setOnInsert, ...update.$set, ...update.$inc });
        return { matchedCount: 0 };
      }
      const next = structuredClone(row);
      for (const [key, by] of Object.entries(update.$inc || {})) next[key] = (next[key] || 0) + by;
      for (const [path, value] of Object.entries(update.$set || {})) {
        if (value === undefined) continue;
        const keys = path.split('.');
        const last = keys.pop();
        keys.reduce((at, key) => at[key], next)[last] = value;
      }
      validate(schema.definition, next);
      Object.assign(row, next);
      return { matchedCount: 1 };
    }
    static findByIdAndDelete(id) { return Model.deleteOne({ _id: id }); }
    static async findOneAndDelete(filter) {
      const row = Model.rows.find((r) => matches(r, filter));
      if (row) Model.rows.splice(Model.rows.indexOf(row), 1);
      return row ? new Model(row, true) : null;
    }
    static async findOneAndUpdate(filter, update, options) {
      if (Object.keys(update).join() !== '$inc') throw new Error('Test database supports only $inc here');
      await Model.updateOne(filter, update, options);
      return Model.findOne(filter);
    }
    static async countDocuments(filter = {}) { return Model.rows.filter((r) => matches(r, filter)).length; }
    static async deleteMany(filter) { Model.rows = Model.rows.filter((r) => !matches(r, filter)); }
    static async deleteOne(filter) {
      const i = Model.rows.findIndex((r) => matches(r, filter));
      if (i >= 0) Model.rows.splice(i, 1);
    }
  }
  Model.schema = schema;
  Model.rows = [];
  Object.assign(Model.prototype, schema.methods);
  models.set(name, Model);
  return Model;
};

// Undoes everything when the work fails. It cannot show what simultaneous
// requests do: real-mongo.test.js covers that.
const connection = {
  transaction: async (work) => {
    const before = [...models.values()].map((Model) => [Model, structuredClone(Model.rows)]);
    try { return await work(); } catch (error) {
      for (const [Model, rows] of before) Model.rows = rows;
      throw error;
    }
  },
};

/* ---------- express.Router ---------- */
const Router = () => {
  const layers = [];
  const add = (method, path, handlers) => layers.push({ method, path, handlers: handlers.flat() });
  const router = { layers, use: (...handlers) => add(null, null, handlers) };
  const verbs = ['get', 'post', 'put', 'patch', 'delete'];
  for (const verb of verbs) router[verb] = (path, ...handlers) => add(verb, path, handlers);
  router.route = (path) => {
    const chain = {};
    for (const verb of verbs) chain[verb] = (...handlers) => { add(verb, path, handlers); return chain; };
    return chain;
  };
  return router;
};

/* ---------- passwords and tokens ---------- */
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const bcrypt = {
  genSalt: async () => crypto.randomBytes(8).toString('hex'),
  hash: async (password, salt) => `${salt}$${sha(salt + password)}`,
  compare: async (password, hash) => {
    const [salt, digest] = hash.split('$');
    return digest === sha(salt + password);
  },
};

const sign = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('base64url');
// Minimal Socket.IO server: records its auth middleware and room actions.
const socketIo = () => ({
  use(fn) { this.authenticate = fn; },
  on(event, fn) { this.connect = fn; },
  in(room) { return { disconnectSockets: () => disconnected.push(room) }; },
});

const jsonwebtoken = {
  sign: (payload, secret) => {
    const now = Math.floor(Date.now() / 1000);
    const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + 2592000 })).toString('base64url');
    return `${body}.${sign(body, secret)}`;
  },
  verify: (token, secret) => {
    const [body, signature] = token.split('.');
    if (signature !== sign(body, secret)) throw new Error('invalid signature');
    return JSON.parse(Buffer.from(body, 'base64url'));
  },
};

/* ---------- module loading ---------- */
const libraries = {
  mongoose: { Schema, model, connection, set() {}, Types: { ObjectId: { isValid: (id) => typeof id === 'string' } } },
  'socket.io': socketIo,
  'node-cache': class { get() {} set() {} del() {} },
  express: { Router },
  bcrypt,
  qrcode: {},
  jsonwebtoken,
  'express-async-handler': (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next),
  'express-rate-limit': () => (req, res, next) => next(), // rate limits are not under test
};
const services = {
  emailService: { 
    sendOTPEmail: async (to, code) => {
      if (mail.working) outbox.push({ to, code });
      return mail.working;
    },
  },
  socketService: { emitEvent() {}, disconnectUser: (id) => disconnected.push(String(id)) },
  // Not part of access control; they need packages that are not installed.
  ETAService: { calculateETA: async () => {} },
  LoyaltyService: { awardPoints: async () => {}, readReward: async () => null, spendOn: async () => {}, returnReward: async () => {}, settlePoints: async () => {} },
  RecommendationService: {},
  pdfService: {},
  notificationService: { noteStatus: async () => {}, notePayment: async () => {}, noteReply: async () => {}, sendNotices: async () => {} },
  reportService: {},
  cacheService: { get() {}, set() {}, del() {} },
};

const install = () => {
  const load = Module._load;
  Module._load = function (request, ...rest) {
    if (libraries[request]) return libraries[request];
    const service = /(?:services\/|^\.\/(?=notificationService))(\w+)$/.exec(request);
    if (service && services[service[1]]) return services[service[1]];
    if (!request.startsWith('.') && !request.startsWith('/') && !/^[A-Za-z]:/.test(request)
        && !Module.isBuiltin(request)) {
      throw new Error(`"${request}" has no test stand-in and was blocked`);
    }
    return load.call(this, request, ...rest);
  };
};

const reset = () => {
  outbox.length = 0;
  disconnected.length = 0;
  mail.working = true;
  for (const Model of models.values()) Model.rows = [];
};

module.exports = { install, reset, outbox, mail, disconnected };
