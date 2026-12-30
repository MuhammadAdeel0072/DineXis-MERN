// Codes sent by email are stored only as a keyed hash, so someone who reads the
// database or a backup cannot sign in with a code that is still valid.
const crypto = require('node:crypto');

const hashCode = (email, code) => crypto.createHmac('sha256', String(process.env.JWT_SECRET))
  .update(`emailed-code:${String(email).toLowerCase()}:${code}`).digest('hex');
const isCode = (stored, email, code) => {
  const a = Buffer.from(String(stored || ''));
  const b = Buffer.from(hashCode(email, code));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

module.exports = { hashCode, isCode };
