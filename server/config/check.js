// Refuses to start a live server with missing or unsafe settings. It names the
// setting and never its value.
const { hasKey } = require('../services/integrations/secretBox');

const isWebAddress = (text, live) => {
  try { const url = new URL(text); return url.origin === text && (url.protocol === 'https:' || (!live && url.protocol === 'http:')); } catch { return false; }
};
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** What is wrong, as sentences. Empty when the server may start. */
const problemsWith = (env) => {
  const wrong = [];
  const need = (ok, text) => { if (!ok) wrong.push(text); };
  const on = (name) => (env[name] || '').trim();
  need(on('MONGO_URI') || on('MONGODB_URI'), 'MONGO_URI is missing');
  const secret = on('JWT_SECRET');
  need(secret.length >= 32 && new Set(secret).size >= 10, 'JWT_SECRET is missing, short or too simple: use at least 32 random characters');
  const origins = on('CORS_ORIGINS').split(',').map((o) => o.trim()).filter(Boolean);
  need(origins.length, 'CORS_ORIGINS is missing: list the addresses of the apps');
  for (const origin of origins) need(isWebAddress(origin, true) || LOCAL.test(origin), 'CORS_ORIGINS must hold https addresses without a path or a final slash');
  need(on('EMAIL_USER') && on('EMAIL_PASS'), 'EMAIL_USER and EMAIL_PASS are missing: customers sign in with emailed codes');
  need(hasKey(), 'INTEGRATIONS_KEY is missing or not 32 bytes in base64: it locks two-step sign-in and provider credentials');
  for (const name of ['ALLOW_UNVERIFIED_SUBSCRIPTION_ACTIVATION', 'ALLOW_UNVERIFIED_WALLET_TOPUP']) need(on(name) !== 'true', `${name} must not be on: it gives away money`);
  need(['', 'required', 'optional'].includes(on('OWNER_TWO_STEP')), 'OWNER_TWO_STEP must be required or optional');
  return wrong;
};

const checkSettings = () => {
  if (process.env.NODE_ENV !== 'production') return;
  const wrong = problemsWith(process.env);
  if (wrong.length) throw new Error(`These settings must be corrected first:\n- ${wrong.join('\n- ')}`);
};

// Seed scripts made these, and their passwords can be read on the internet.
const KNOWN_LOGINS = { 'admin@dinexis.com': ['admin123'], 'chef@dinexis.com': ['chef123', 'password123'], 'rider@dinexis.com': ['rider123', 'password123'] };
/** Accounts that anyone could sign in to. */
const knownLogins = async () => {
  const found = [];
  for (const user of await require('../models/User').find({ email: { $in: Object.keys(KNOWN_LOGINS) }, isActive: { $ne: false } })) {
    for (const password of KNOWN_LOGINS[user.email]) if (await user.matchPassword(password)) found.push(user.email);
  }
  return found;
};
const checkAccounts = async () => {
  if (process.env.NODE_ENV !== 'production') return;
  const found = await knownLogins();
  if (found.length) throw new Error(`These accounts have a password that is public. Change it or remove them first: ${found.join(', ')}`);
};

module.exports = { checkSettings, checkAccounts, problemsWith };
