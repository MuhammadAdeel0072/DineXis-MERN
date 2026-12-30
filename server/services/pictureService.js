// Photos are sent inside a request as text and kept apart from the records.
const crypto = require('node:crypto');
const Picture = require('../models/Picture');
const { httpError } = require('./httpError');

const ADDRESS = '/api/pictures/';
const INSIDE = /^data:image\/(?:png|jpe?g|webp|gif);base64,/;
const LARGEST = 6 * 1024 * 1024;

// By what the file really is, not by what it is called.
const typeOf = (data) => {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (/^GIF8[79]a/.test(data.toString('latin1', 0, 6))) return 'image/gif';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};
const isInside = (value) => typeof value === 'string' && INSIDE.test(value);

/** Keeps a photo that came as text and gives its address. Anything else is given back as it is. */
const keepPicture = async (value, by) => {
  if (!isInside(value)) return value;
  const data = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
  const type = typeOf(data);
  if (!type) throw httpError(400, 'Choose a picture (PNG, JPEG, WebP or GIF)');
  if (data.length > LARGEST) throw httpError(400, 'Choose a picture smaller than 6 MB');
  const _id = crypto.randomBytes(16).toString('hex');
  await Picture.create([{ _id, type, data, by }]);
  return ADDRESS + _id;
};
const idOf = (address) => (typeof address === 'string' && address.startsWith(ADDRESS) ? address.slice(ADDRESS.length) : null);
/** Forget a photo that nothing shows any more. */
const dropPicture = async (address) => { const _id = idOf(address); if (_id) await Picture.deleteOne({ _id }); };

module.exports = { keepPicture, dropPicture, isInside, idOf };
