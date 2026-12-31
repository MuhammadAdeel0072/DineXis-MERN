// Health on a new Vercel instance, through the function that Vercel calls.
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

console.log = () => {}; console.error = () => {};
const state = { connected: false };
let connect;
const put = (name, exports) => { const file = require.resolve(name); require.cache[file] = { id: file, filename: file, loaded: true, exports }; };
put('../config/db', () => connect());
put('../server', (req, res) => { res.end(JSON.stringify({ database: state.connected ? 'connected' : 'disconnected' })); });
const handler = require('../../api/index');

const ask = () => new Promise((resolve, reject) => {
  const server = http.createServer(handler).listen(0, '127.0.0.1', async () => {
    const began = Date.now();
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
      resolve({ status: res.status, text: await res.text(), took: Date.now() - began });
    } catch (error) { reject(error); } finally { server.closeAllConnections(); server.close(); }
  });
});
afterEach(() => { state.connected = false; });

test('the first request of a new instance connects before it tells', async () => {
  connect = () => new Promise((r) => { setTimeout(() => { state.connected = true; r(); }, 150); });
  assert.deepEqual(JSON.parse((await ask()).text), { database: 'connected' });
});
test('a failed connection is told without its reason or address', async () => {
  connect = async () => { throw new Error('mongodb+srv://owner:secret@cluster.example.test refused'); };
  const { status, text } = await ask();
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(text), { database: 'disconnected' });
});
test('a database that never answers does not hold health up', async () => {
  connect = () => new Promise(() => {});
  const { text, took } = await ask();
  assert.deepEqual(JSON.parse(text), { database: 'disconnected' });
  assert.ok(took >= 4500 && took < 8000, `${took} ms`);
});
