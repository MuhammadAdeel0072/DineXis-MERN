// The second step of signing in: a code from an authenticator app (RFC 6238:
// SHA-1, 30 seconds, 6 digits). The secret is kept locked (see secretBox.js).
const crypto = require('node:crypto');
const { lock, unlock } = require('./integrations/secretBox');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;
const ROLES = ['admin', 'manager', 'cashier', 'waiter']; // those with an app that asks for the code

const toBase32 = (bytes) => {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  return bits.match(/.{1,5}/g).map((five) => ALPHABET[parseInt(five.padEnd(5, '0'), 2)]).join('');
};
const fromBase32 = (text) => {
  const bits = [...text].map((letter) => ALPHABET.indexOf(letter).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((eight) => parseInt(eight, 2)));
};

const codeAt = (secret, step) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const from = mac[19] & 15;
  return String((mac.readUInt32BE(from) & 0x7fffffff) % 1000000).padStart(6, '0');
};
const stepNow = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/** The step a code belongs to, or null. Accepts the step before and after, for clocks that differ. */
const findStep = (secret, code, now) => {
  const given = String(code).replace(/\s/g, '');
  if (!/^\d{6}$/.test(given)) return null;
  const step = stepNow(now);
  return [step, step - 1, step + 1].find((s) => crypto.timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(given))) ?? null;
};

const place = (user) => `two-step:${user._id}`;
const newSecret = () => toBase32(crypto.randomBytes(20));
const lockSecret = (user, secret) => lock(secret, place(user));
const readSecret = (user, box) => unlock(box, place(user));

const hashRecovery = (user, code) => crypto.createHash('sha256').update(`${user._id}:${String(code).toUpperCase().replace(/[^A-Z2-7]/g, '')}`).digest('hex');
const newRecoveryCodes = () => Array.from({ length: 8 }, () => toBase32(crypto.randomBytes(10)).replace(/(.{4})(?=.)/g, '$1-'));

/** Must owners have it? Yes when live, unless OWNER_TWO_STEP says "optional". */
const isRequired = () => (process.env.OWNER_TWO_STEP
  ? process.env.OWNER_TWO_STEP === 'required' : process.env.NODE_ENV === 'production' && !process.env.VERCEL);
const isMissing = (user) => isRequired() && user?.role === 'admin' && !user.twoStepOn;

module.exports = { ROLES, codeAt, stepNow, findStep, newSecret, lockSecret, readSecret, hashRecovery, newRecoveryCodes, isRequired, isMissing };
