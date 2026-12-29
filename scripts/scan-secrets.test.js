const { test } = require('node:test');
const assert = require('node:assert/strict');
const { find } = require('./scan-secrets');

// Put together here, so that this file holds nothing that looks like a secret.
const random = 'Zk3uQ9xWb7RtLm2PvNc8Hs5J';
const samples = [`sk_${'test'}_${random}`, `sk-ant-${random}`, `mongodb+srv://${'owner'}:${random}@cluster0.abcde.mongodb.net/live`, `whsec_${random}`, `${'-----BEGIN'} PRIVATE KEY-----\n${random}`, `${'eyJ'}hbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMzQ1Njc4OSJ9.${random}`];

test('finds secrets in text, in binary files and in UTF-16', () => {
  for (const secret of samples) {
    for (const bytes of [Buffer.from(`KEY=${secret}\n`), Buffer.concat([Buffer.from([0, 1, 255, 0]), Buffer.from(` ${secret} `), Buffer.from([0, 7])]), Buffer.from(`KEY=${secret}`, 'utf16le')]) assert.equal(find(bytes).length, 1, secret.slice(0, 9));
  }
});
test('says where, never what', () => assert.ok(!JSON.stringify(samples.flatMap((s) => find(Buffer.from(s)))).includes(random)));
test('leaves examples alone', () => {
  for (const text of ['mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/x', 'mongodb://127.0.0.1:27117', 'sk_test_...', 'STRIPE_SECRET_KEY=']) assert.deepEqual(find(Buffer.from(text)), []);
});
