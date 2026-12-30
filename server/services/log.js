// Logs of a live server: one JSON line each, with the request they belong to and
// without personal details. console.* is replaced as a whole, so a message
// written anywhere, or by a library, is cleaned as well.
const { AsyncLocalStorage } = require('node:async_hooks');
const { format } = require('node:util');

const current = new AsyncLocalStorage();
const RULES = [
  [/[^\s@"'<>:=(,]+@[^\s@"'<>),]+\.[a-z]{2,}/gi, '[email]'],
  [/\bmongodb(\+srv)?:\/\/[^\s"']+/gi, '[database address]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [secret]'],
  [/\b(sk|pk|rk|whsec|sec)_[A-Za-z0-9_-]{8,}/g, '[secret]'],
  [/((?:password|secret|token|otp|api_?key|authorization)["']?\s*[:=]\s*)(["']?)[^\s"',}]+\2/gi, '$1[secret]'],
  [/(?<![\d.-])(?:\+?92|0)[\s-]?3\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/g, '[phone]'],
];
const clean = (text) => RULES.reduce((out, [pattern, instead]) => out.replace(pattern, instead), String(text));

const write = (level, message, fields) => {
  const line = JSON.stringify({ time: new Date().toISOString(), level, message: clean(message).slice(0, 4000), ...current.getStore(), ...fields });
  (level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
};

const install = () => {
  for (const [name, level] of [['log', 'info'], ['info', 'info'], ['warn', 'warn'], ['error', 'error'], ['debug', 'debug']]) {
    console[name] = (...args) => write(level, format(...args));
  }
};

module.exports = { install, clean, write, current };
