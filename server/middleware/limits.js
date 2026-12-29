// Limits on requests. Sign-in attempts are counted in the database, so neither a
// restart nor a second server forgets them.
const crypto = require('node:crypto');
const net = require('node:net');
const rateLimit = require('express-rate-limit');
const RateCount = require('../models/RateCount');
const { readToken } = require('../services/session');

/** One IPv6 customer has a whole /64, so that counts as one address. */
const addressOf = (req) => {
  const ip = String(req.ip || 'unknown');
  if (!net.isIPv6(ip) || ip.startsWith('::ffff:')) return ip.replace('::ffff:', '');
  const [head, tail = ''] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const all = ip.includes('::') ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left;
  return `${all.slice(0, 4).join(':')}::/64`;
};

class DatabaseStore {
  constructor(name) { this.name = name; this.localKeys = false; }
  init({ windowMs }) { this.windowMs = windowMs; }
  // Hashed: the key holds an email address.
  id(key) { return crypto.createHash('sha256').update(`${this.name}|${key}`).digest('hex'); }
  async increment(key) {
    const now = new Date();
    const running = { $gt: ['$until', now] };
    const change = [{ $set: {
      hits: { $cond: [running, { $add: ['$hits', 1] }, 1] },
      until: { $cond: [running, '$until', new Date(now.getTime() + this.windowMs)] },
    } }];
    const add = () => RateCount.collection.findOneAndUpdate({ _id: this.id(key) }, change, { upsert: true, returnDocument: 'after' });
    // Two first attempts at the same moment: one of them must ask again.
    const row = await add().catch((error) => { if (error.code !== 11000) throw error; return add(); });
    return { totalHits: row.hits, resetTime: row.until };
  }
  // Called after the answer was sent, with nobody waiting for the result: a
  // failure here must not reach the process, which it would end.
  async decrement(key) {
    await RateCount.collection.updateOne({ _id: this.id(key), hits: { $gt: 0 } }, { $inc: { hits: -1 } })
      .catch((error) => console.error('An attempt could not be uncounted:', error.message));
  }
  async resetKey(key) { await RateCount.collection.deleteOne({ _id: this.id(key) }); }
}

const answer = (message) => ({ status: 429, message });
const stored = (name, windowMs, max, message, keyGenerator, extra) => rateLimit({
  windowMs, max, message: answer(message), standardHeaders: true, legacyHeaders: false, keyGenerator, store: new DatabaseStore(name), ...extra,
});

const MINUTE = 60 * 1000;
// Emails are matched without regard to capitals, so limits must be too.
const emailOf = (req) => String(req.user?.email || req.body?.email || 'unknown').trim().toLowerCase();
const both = (req) => `${addressOf(req)}|${emailOf(req)}`;
const failuresOnly = { skipSuccessfulRequests: true };

// One person at one address; one account from anywhere; one address on any
// account (guessing one password for many people).
const TRY_LATER = 'Too many attempts. Please try again later.';
const perAccount = stored('account', 60 * MINUTE, 100, TRY_LATER, emailOf, failuresOnly);
const perAddress = stored('address', 15 * MINUTE, 100, TRY_LATER, addressOf, failuresOnly);
const loginLimiter = [stored('login', 15 * MINUTE, 20, 'Too many login attempts. Please try again later.', both), perAccount, perAddress];
const otpVerifyLimiter = [stored('verify', 5 * MINUTE, 5, 'Too many verification attempts. Please request a new OTP.', both), perAccount, perAddress];
const twoStepLimiter = [stored('two-step', 5 * MINUTE, 10, TRY_LATER, both), perAccount];
const otpSendLimiter = [
  stored('send', MINUTE, 3, 'Too many OTP requests. Please wait 1 minute before trying again.', both),
  // An address cannot be used to fill many mailboxes, nor can one mailbox be filled.
  stored('send-address', 60 * MINUTE, 60, TRY_LATER, addressOf),
  stored('send-mailbox', 60 * MINUTE, 10, TRY_LATER, emailOf),
];

// Everything else. All devices of a restaurant share one address, so people who
// are signed in are counted each on their own.
const personOf = (req) => {
  const [kind, token] = String(req.headers.authorization || '').split(' ');
  if (kind !== 'Bearer' || !token) return null;
  try { return readToken(token).id; } catch { return null; } // not a real token
};
const isSignedIn = (req) => Boolean(personOf(req));
const whoAsks = (req) => { const person = personOf(req); return person ? `person|${person}` : addressOf(req); };
const generalLimiter = rateLimit({
  windowMs: 15 * MINUTE, max: 1000, keyGenerator: whoAsks, standardHeaders: true, legacyHeaders: false,
  message: answer('Too many requests. Please wait a few minutes.'),
});

module.exports = { twoStepLimiter, otpSendLimiter, otpVerifyLimiter, loginLimiter, generalLimiter, isSignedIn, addressOf };
