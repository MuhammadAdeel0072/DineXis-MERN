// Locks provider credentials before they are saved. The key is only in the
// environment, so a copy of the database alone opens nothing.
//   INTEGRATIONS_KEY           32 random bytes, base64: openssl rand -base64 32
//   INTEGRATIONS_KEY_PREVIOUS  the key before, while credentials move to a new one
const crypto = require('node:crypto');
const { httpError } = require('../httpError');

const readKey = (name) => {
  const text = (process.env[name] || '').trim();
  if (!text) return null;
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length !== 32) throw httpError(409, `${name} must be 32 bytes in base64`);
  return { bytes, id: crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8) };
};

const hasKey = () => {
  try { return Boolean(readKey('INTEGRATIONS_KEY')); } catch { return false; }
};

/** `place` ties the text to one field of one connection: moved elsewhere, it does not open. */
const lock = (text, place) => {
  const key = readKey('INTEGRATIONS_KEY');
  if (!key) throw httpError(409, 'Set INTEGRATIONS_KEY on the server before you save credentials');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key.bytes, iv);
  cipher.setAAD(Buffer.from(place));
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', key.id, iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.');
};

const unlock = (box, place) => {
  const [version, id, iv, tag, body] = String(box).split('.');
  const key = ['INTEGRATIONS_KEY', 'INTEGRATIONS_KEY_PREVIOUS'].map(readKey).find((k) => k?.id === id);
  if (version !== 'v1' || !key) throw httpError(409, 'These credentials were saved with another key. Enter them again.');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key.bytes, Buffer.from(iv, 'base64'), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(place));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw httpError(409, 'These credentials cannot be read. Enter them again.');
  }
};

module.exports = { lock, unlock, hasKey };
