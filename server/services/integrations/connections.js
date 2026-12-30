// The accounts at outside services: their settings, locked credentials, state.
const mongoose = require('mongoose');
const Connection = require('../../models/IntegrationConnection');
const { catalogue } = require('./providers');
const { lock, unlock, hasKey } = require('./secretBox');
const { ProviderError, clean } = require('./providerCall');
const { runInTransaction } = require('../transaction');
const { recordAudit } = require('../auditService');
const { httpError } = require('../httpError');
const { readBranch } = require('../branchService');

const LABEL = { sandbox: 'sandbox', production: 'live' };
const nameOf = ({ provider, environment }) => `${catalogue[provider]?.name || provider} (${LABEL[environment]})`;
const placeOf = (connection, field) => `${connection._id}:${field}`;
const hintOf = (text) => (text.length >= 12 ? text.slice(-4) : '');

const load = async (id) => {
  const found = mongoose.isValidObjectId(id) && await Connection.findById(id);
  if (!found || !catalogue[found.provider]) throw httpError(404, 'Connection not found');
  return found;
};

const secretsOf = (connection) => Object.fromEntries([...(connection.secrets || new Map())].map(([field, { box }]) => [field, unlock(box, placeOf(connection, field))]));

/** What a provider file works with. Credentials exist only in here. */
const contextOf = (connection) => ({
  connection,
  provider: catalogue[connection.provider],
  environment: connection.environment,
  sandbox: connection.environment === 'sandbox',
  settings: connection.settings || {},
  secrets: secretsOf(connection),
  /** Keep new credentials that the provider gave, such as a renewed token. */
  keepSecrets: (values) => keepSecrets(connection, values),
});

const keepSecrets = async (connection, values) => {
  const changes = {};
  for (const [field, value] of Object.entries(values)) changes[`secrets.${field}`] = { box: lock(value, placeOf(connection, field)), hint: '', at: new Date() };
  await Connection.updateOne({ _id: connection._id }, { $set: changes });
};

/** The connection in use for a kind of work, or null. Fiscal ones are per branch. */
const activeFor = (kind, branch = null) => Connection.findOne({ kind, branch: branch || null, enabled: true });

/** What is still missing before it can be switched on. */
const missingFor = (connection) => {
  const provider = catalogue[connection.provider];
  const missing = [];
  if (!hasKey()) missing.push('INTEGRATIONS_KEY on the server');
  if (provider.needsPublicUrl && !process.env.PUBLIC_URL) missing.push('PUBLIC_URL on the server');
  for (const { key, label, optional } of provider.secrets) if (!optional && !connection.secrets?.get(key)) missing.push(label);
  for (const { key, label, required } of provider.settings) if (required && [undefined, '', null, false].includes(connection.settings?.[key])) missing.push(label);
  return [...missing, ...(provider.missing?.(connection) || [])];
};

const view = (connection, { full }) => {
  const provider = catalogue[connection.provider];
  return {
    _id: String(connection._id), provider: connection.provider, name: provider.name, kind: connection.kind, environment: connection.environment,
    branch: connection.branch ? String(connection.branch) : null, enabled: connection.enabled, health: connection.health, webhooks: connection.webhooks,
    ...(full && {
      settings: connection.settings || {},
      secrets: Object.fromEntries(provider.secrets.map(({ key }) => {
        const saved = connection.secrets?.get(key);
        return [key, saved ? { saved: true, hint: saved.hint, at: saved.at } : { saved: false }];
      })),
      signedIn: provider.signIn ? Boolean(connection.secrets?.get('refreshToken')) : undefined,
      missing: missingFor(connection),
      updatedAt: connection.updatedAt,
    }),
  };
};

const readSetting = (field, value) => {
  const wrong = (why) => httpError(400, `${field.label}: ${why}`);
  if (field.type === 'yes') {
    if (typeof value !== 'boolean') throw wrong('choose yes or no');
    return value;
  }
  if (field.type === 'number') {
    if (value === '' || value === null) return undefined;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < field.min || value > field.max) throw wrong(`enter a whole number from ${field.min} to ${field.max}`);
    return value;
  }
  if (typeof value !== 'string' || value.trim().length > 200) throw wrong('enter at most 200 letters');
  const text = value.trim();
  if (text && field.options && !field.options.some((o) => o.value === text)) throw wrong('choose one of the options');
  if (text && field.pattern && !new RegExp(field.pattern).test(text)) throw wrong(field.patternHelp || 'this does not look right');
  return text;
};

const readChanges = (provider, { settings = {}, secrets = {} }) => {
  if (typeof settings !== 'object' || typeof secrets !== 'object' || !settings || !secrets) throw httpError(400, 'Nothing to save');
  const clear = {};
  const values = {};
  for (const field of provider.settings) if (settings[field.key] !== undefined) clear[field.key] = readSetting(field, settings[field.key]);
  for (const { key, label } of provider.secrets) {
    const value = secrets[key];
    if (value === undefined || value === '') continue; // left empty: keep the saved one
    if (typeof value !== 'string' || value.trim().length > 4000) throw httpError(400, `${label}: this is not valid`);
    values[key] = value.trim();
  }
  return { clear, values };
};

/** Create or change a connection. Credentials go in and never come out. */
const saveConnection = async ({ provider: key, environment, branchId, settings, secrets }, actor) => {
  const provider = catalogue[key];
  if (!provider) throw httpError(404, 'Unknown provider');
  if (!provider.environments.includes(environment)) throw httpError(400, 'Choose sandbox or live');
  const branch = provider.perBranch && branchId ? await readBranch(branchId, { active: false }) : null;
  const { clear, values } = readChanges(provider, { settings, secrets });
  if (Object.keys(values).length && !hasKey()) throw httpError(409, 'Set INTEGRATIONS_KEY on the server before you save credentials');
  return runInTransaction(async () => {
    const where = { provider: key, environment, branch: branch || null };
    const connection = (await Connection.findOne(where)) || new Connection({ ...where, kind: provider.kind });
    connection.settings = { ...connection.settings, ...clear };
    connection.markModified('settings');
    for (const [field, value] of Object.entries(values)) connection.secrets.set(field, { box: lock(value, placeOf(connection, field)), hint: hintOf(value), at: new Date() });
    // Other credentials may belong to another account.
    if (Object.keys(values).length) connection.health = { state: 'untested' };
    if (connection.enabled) {
      const missing = missingFor(connection);
      if (missing.length) throw httpError(409, `This connection is in use, so it needs: ${missing.join(', ')}`);
    }
    connection.changedBy = actor._id;
    await connection.save();
    const changed = [...Object.keys(clear).map((k) => provider.settings.find((f) => f.key === k).label), ...Object.keys(values).map((k) => `${provider.secrets.find((f) => f.key === k).label} (new)`)];
    await recordAudit(actor, 'integration.changed', `Changed ${nameOf(connection)}: ${changed.join(', ') || 'nothing'}`, { entity: 'integration', entityId: connection._id });
    return connection;
  });
};

const setHealth = (id, state, message) => Connection.updateOne({ _id: id }, { $set: { health: { state, message: message && clean(message), at: new Date() } } });

/** Ask the provider a harmless question. Only its real answer counts. */
const testConnection = async (id, actor) => {
  const connection = await load(id);
  const provider = catalogue[connection.provider];
  let state = 'ok';
  let message;
  try {
    ({ state = 'ok', message } = await provider.test(contextOf(connection)));
  } catch (error) {
    if (!(error instanceof ProviderError) && !error.status) throw error;
    [state, message] = ['problem', error.message];
  }
  await setHealth(connection._id, state, message);
  await recordAudit(actor, 'integration.tested', `Tested ${nameOf(connection)}: ${state === 'ok' ? 'it works' : state === 'untested' ? 'it cannot be tested' : 'there is a problem'}`, { entity: 'integration', entityId: connection._id });
  return load(id);
};

const setEnabled = (id, enabled, actor) => runInTransaction(async () => {
  if (typeof enabled !== 'boolean') throw httpError(400, 'Choose on or off');
  const connection = await load(id);
  if (connection.enabled === enabled) return connection;
  if (enabled) {
    const missing = missingFor(connection);
    if (missing.length) throw httpError(409, `Still missing: ${missing.join(', ')}`);
    if (connection.health.state === 'problem' || (connection.health.state === 'untested' && !catalogue[connection.provider].untestable)) {
      throw httpError(409, 'Test the connection first. It can be switched on when the test works.');
    }
    if (await activeFor(connection.kind, connection.branch)) throw httpError(409, 'Another connection of this kind is in use. Switch that one off first.');
    await catalogue[connection.provider].beforeEnable?.(connection);
  }
  connection.enabled = enabled;
  connection.changedBy = actor._id;
  await connection.save();
  await recordAudit(actor, enabled ? 'integration.on' : 'integration.off', `Switched ${nameOf(connection)} ${enabled ? 'on' : 'off'}`, { entity: 'integration', entityId: connection._id });
  return connection;
});

/** Forget the credentials. The history of what was sent stays. */
const removeCredentials = (id, actor) => runInTransaction(async () => {
  const connection = await load(id);
  if (connection.enabled) throw httpError(409, 'Switch it off before you remove the credentials');
  connection.secrets = new Map();
  connection.health = { state: 'untested' };
  await connection.save();
  await recordAudit(actor, 'integration.credentials_removed', `Removed the credentials of ${nameOf(connection)}`, { entity: 'integration', entityId: connection._id });
  return connection;
});

const listConnections = (filter = {}) => Connection.find(filter).sort({ provider: 1, environment: 1, branch: 1 });

module.exports = { nameOf, load, contextOf, activeFor, view, missingFor, saveConnection, testConnection, setEnabled, setHealth, removeCredentials, listConnections, keepSecrets };
