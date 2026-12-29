// What a new password must be. Passwords chosen before keep working.
const { httpError } = require('./httpError');

const SHORTEST = { staff: 12, customer: 8 };
const LONGEST = 128;
// Words that make up most guessed passwords, without their digits and signs.
const COMMON = new Set(['password', 'passw', 'pass', 'admin', 'administrator', 'welcome', 'letmein', 'login', 'qwerty', 'qwertyuiop', 'asdfgh', 'asdfghjkl', 'zxcvbnm',
  'iloveyou', 'pakistan', 'lahore', 'karachi', 'islamabad', 'dinexis', 'restaurant', 'changeme', 'secret', 'test', 'user', 'abc', 'abcd', 'abcdef', 'abcdefgh']);
const SIGNS = { '@': 'a', 0: 'o', 1: 'i', 3: 'e', $: 's', 5: 's' };

const isCommon = (password, email) => {
  const plain = password.toLowerCase();
  const words = [plain, plain.replace(/[@01$35]/g, (sign) => SIGNS[sign])].map((text) => text.replace(/[^a-z]/g, ''));
  const name = String(email || '').toLowerCase().split('@')[0];
  return new Set(plain).size < 5 || /^\d+$/.test(plain) || words.some((word) => COMMON.has(word) || (word && word === name.replace(/[^a-z]/g, '')));
};

/** Refuses a new password that is short or easily guessed. */
const checkPassword = (password, { staff = false, email } = {}) => {
  const shortest = staff ? SHORTEST.staff : SHORTEST.customer;
  if (typeof password !== 'string' || password.length < shortest) throw httpError(400, `Use a password of at least ${shortest} characters`);
  if (password.length > LONGEST) throw httpError(400, `Use a password of at most ${LONGEST} characters`);
  if (isCommon(password, email)) throw httpError(400, 'This password is easy to guess. Try a few unrelated words.');
};

module.exports = { checkPassword, SHORTEST };
