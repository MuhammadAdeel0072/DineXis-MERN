// How long a sign-in lasts. Staff devices are shared and see everyone's orders
// and money, so theirs ends after one working day.
const { createSecretKey } = require('node:crypto');
const jwt = require('jsonwebtoken');

const CUSTOMER_HOURS = 30 * 24;
const staffHours = () => {
  const hours = Number(process.env.STAFF_SESSION_HOURS);
  return hours >= 1 && hours <= CUSTOMER_HOURS ? hours : 16;
};
const hoursFor = (user) => (user.role === 'customer' ? CUSTOMER_HOURS : staffHours());

const signToken = (user) => jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: `${hoursFor(user)}h` });
// Given as text, the library first tries it as a public key, on every request.
let ready = {};
const secretKey = () => {
  const text = process.env.JWT_SECRET;
  if (text && ready.text !== text) ready = { text, key: createSecretKey(Buffer.from(text)) };
  return text && ready.key;
};
const readToken = (token) => jwt.verify(token, secretKey(), { algorithms: ['HS256'] });

/**
 * Tokens issued before tokenVersion existed carry no version and count as 0.
 * The age is checked here too, because a token may be older than this rule or
 * than the person's present role.
 */
const isTokenCurrent = (decoded, user) => (decoded.tv || 0) === (user.tokenVersion || 0)
  && !(decoded.iat && Date.now() / 1000 - decoded.iat > hoursFor(user) * 3600);

module.exports = { signToken, readToken, isTokenCurrent };
