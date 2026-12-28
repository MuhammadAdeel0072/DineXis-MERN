// Phase 8E: one balanced entry in Xero for each closed day.
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { dayLines, withAccounts, compareLines, missingAccounts } = require('../services/accountingRules');
const { real, skipNote, as, open, ok, status, person, request, outside, work, jobs, connection, enable, mongoose, test: check } = require('./helpers/integrations');

const CHOSEN = { sales: '200', tax: '820', cash: '090', difference: '860', suppliers: '801', 'expense:Ingredients': '310', 'expense:Utilities': '489', EasyPaisa: '600', Bank: '600', other_cash: '600' };
const total = (lines) => Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;

describe('A day as one entry', () => {
  const figures = {
    accounts: [{ account: 'cash', received: 1160, refunds: 100, expenses: 50 }, { account: 'EasyPaisa', received: 580, refunds: 0, expenses: 200 }],
    sales: { net: 1420, tax: 220 }, expenses: { byCategory: { Ingredients: 200, Utilities: 50 } }, cash: { difference: -10 },
  };
  test('it adds up to nothing, and supplier bills count when the goods arrive', () => {
    const lines = dayLines(figures, { bought: 900, paidToSuppliers: 150 });
    assert.equal(total(lines), 0);
    const sum = (key) => total(lines.filter((l) => l.key === key));
    assert.deepEqual([sum('cash'), sum('EasyPaisa'), sum('sales'), sum('tax'), sum('expense:Ingredients'), sum('suppliers'), sum('difference')], [1000, 380, -1420, -220, 950, -750, 10]);
  });
  test('figures that do not fit together are never sent', () => {
    assert.throws(() => dayLines({ ...figures, sales: { net: 1400, tax: 220 } }), /does not add up/);
  });
  test('accounts that were not chosen are named', () => {
    assert.deepEqual(withAccounts(dayLines(figures), { ...CHOSEN, EasyPaisa: undefined }).missing, ['EasyPaisa account']);
    assert.equal(missingAccounts({}).length, 3);
  });
  test('a comparison shows only what differs', () => {
    assert.deepEqual(compareLines([{ account: '1', amount: 5 }, { account: '1', amount: 5 }, { account: '2', amount: -10 }], [{ account: '1', amount: 10 }, { account: '3', amount: -10 }]), [{ account: '2', here: -10, there: 0 }, { account: '3', here: 0, there: -10 }]);
  });
});

describe('Closed days in Xero', { skip: real ? false : skipNote }, () => {
  let place; let manager; let cashier; let day; let saved;
  before(() => outside.connect());
  after(() => outside.disconnect());
  beforeEach(async () => {
    place = await open(); outside.reset();
    manager = await person('manager'); cashier = await person('cashier');
    const timezone = ['Asia/Karachi', 'America/New_York', 'Pacific/Auckland'].find((zone) => {
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
      return hour >= 1 && hour < 14;
    });
    await ok(as(place.admin, 'PUT', '/api/settings', { timezone, businessDayStartHour: 0, taxRatePercent: 16 }));
    day = (await ok(request('GET', '/api/settings'))).businessDate;
    saved = await connection(place, { provider: 'xero', environment: 'sandbox', secrets: outside.KEYS.xero, settings: { from: day } });
  });
  const signIn = async (code = 'good-code', change = (s) => s) => {
    const { url } = await ok(as(place.admin, 'POST', `/api/integrations/connections/${saved._id}/sign-in`));
    const state = new URL(url).searchParams.get('state');
    const res = await fetch(`${base()}/api/integrations/return?${new URLSearchParams({ state: change(state), code })}`, { redirect: 'manual' });
    return { state, result: new URL(res.headers.get('location')).searchParams.get('signin'), url };
  };
  const base = () => `http://127.0.0.1:${require('./helpers/realServer').address().port}`;
  const choose = (accounts = CHOSEN) => as(place.admin, 'PUT', `/api/integrations/connections/${saved._id}/accounts`, { accounts });
  const ready = async () => {
    assert.equal((await signIn()).result, 'ok');
    await ok(choose());
    await check(place, saved._id);
    await ok(enable(place, saved._id));
  };
  const trade = async () => {
    await ok(as(cashier, 'POST', '/api/shifts', { openingFloat: 1000 }));
    await ok(as(cashier, 'POST', '/api/pos/orders', { orderItems: [{ product: String(place.dish._id), qty: 2 }], orderType: 'pickup', payment: { method: 'cash', tendered: 5000 } }));
    await ok(as(manager, 'POST', '/api/expenses', { title: 'Power', amount: 300, category: 'Utilities', paidFrom: 'Bank' }));
    await ok(as(cashier, 'POST', '/api/shifts/current/close', { countedCash: 2150 }));
  };
  const close = async () => {
    const { checks } = await ok(as(place.admin, 'GET', `/api/finance/days/${day}`));
    return ok(as(place.admin, 'POST', '/api/finance/closings', { day, reasons: Object.fromEntries(checks.filter((c) => !c.mustFix).map((c) => [c.key, 'Will be done tomorrow'])) }));
  };
  const entries = async () => (await ok(as(place.admin, 'GET', '/api/integrations/accounting'))).rows;

  test('signing in works once per link, and keeps the tokens locked', async () => {
    assert.match((await signIn('good-code', () => 'made-up')).result, /expired/);
    const first = await signIn();
    assert.equal(first.result, 'ok');
    assert.equal(new URL(first.url).searchParams.get('redirect_uri'), 'http://shop.example.test/api/integrations/return');
    const again = await fetch(`${base()}/api/integrations/return?state=${first.state}&code=good-code`, { redirect: 'manual' });
    assert.match(decodeURIComponent(again.headers.get('location')), /expired/);
    assert.notEqual((await signIn('stolen')).result, 'ok');
    const raw = JSON.stringify(await mongoose.connection.db.collection('integrationconnections').find().toArray());
    for (const secret of ['access-1', 'refresh-1', outside.KEYS.xero.clientSecret]) assert.equal(raw.includes(secret), false);
    const { connections } = await ok(as(place.admin, 'GET', '/api/integrations'));
    assert.deepEqual([connections[0].signedIn, connections[0].settings.organisationName], [true, 'Demo Company']);
  });

  test('it needs accounts from the list before it can be switched on', async () => {
    await signIn();
    await check(place, saved._id);
    assert.match((await enable(place, saved._id)).body.message, /Sales, before tax/);
    assert.equal(await status(choose({ ...CHOSEN, sales: '999' })), 400);
    assert.equal(await status(choose({ ...CHOSEN, cash: '010' })), 400, 'Xero refuses bank accounts in entries');
    await ok(choose());
    assert.equal((await ok(enable(place, saved._id))).enabled, true);
  });

  test('closing a day sends one draft that adds up; an open day is never sent', async () => {
    await ready();
    await trade();
    await work();
    assert.equal(outside.journals.length, 0);
    await close();
    await work();
    const [journal] = outside.journals;
    const lines = Object.fromEntries(journal.JournalLines.map((l) => [`${l.AccountCode} ${l.Description}`, l.LineAmount]));
    assert.deepEqual([journal.Date, journal.Status, total(journal.JournalLines.map((l) => ({ amount: l.LineAmount })))], [day, 'DRAFT', 0]);
    assert.deepEqual([lines['200 Sales, less refunds'], lines['820 Tax collected'], lines['090 Received, less refunds'], lines['489 Utilities'], lines['860 Cash too much or too little']], [-1000, -160, 1160, 300, 10]);
    const [entry] = await entries();
    assert.deepEqual([entry.state, entry.day, entry.externalId], ['sent', day, journal.ManualJournalID]);
    assert.equal((await ok(as(place.admin, 'POST', `/api/integrations/accounting/${entry._id}/compare`))).match.state, 'same');
    journal.JournalLines[0].LineAmount += 5;
    assert.equal((await ok(as(place.admin, 'POST', `/api/integrations/accounting/${entry._id}/compare`))).match.state, 'different');
    journal.Status = 'VOIDED';
    assert.equal((await ok(as(place.admin, 'POST', `/api/integrations/accounting/${entry._id}/compare`))).match.state, 'gone');
  });

  test('when the answer is lost, the entry is found again, not entered twice', async () => {
    await ready();
    await trade();
    outside.trouble = [({ who, method, path }) => (who === 'xero' && method === 'POST' && path.endsWith('ManualJournals') ? 'lost' : undefined)];
    await close();
    await work();
    assert.equal((await entries())[0].state, 'unknown');
    outside.trouble = [];
    await work(3600000);
    assert.deepEqual([(await entries())[0].state, outside.journals.length], ['sent', 1]);
  });

  test('days closed earlier are sent on request, once', async () => {
    await trade();
    await close();
    await ready();
    assert.equal(outside.journals.length, 0);
    const send = () => ok(as(place.admin, 'POST', '/api/integrations/accounting/send-missing'));
    assert.deepEqual([(await send()).planned, (await send()).planned], [1, 0]);
    await work();
    assert.equal(outside.journals.length, 1);
  });

  test('a missing account stops the entry with its name, and it goes out later', async () => {
    await signIn();
    await ok(choose({ sales: '200', tax: '820', cash: '090' }));
    await check(place, saved._id);
    await ok(enable(place, saved._id));
    await trade();
    await close();
    await work();
    const [entry] = await entries();
    assert.deepEqual([entry.state, /Bank transfers/.test(entry.problem), outside.journals.length], ['failed', true, 0]);
    await ok(choose());
    const [job] = await jobs({ type: 'accounting.day' });
    await ok(as(place.admin, 'POST', `/api/integrations/jobs/${job._id}/retry`));
    await work();
    assert.deepEqual([(await entries())[0].state, outside.journals.length], ['sent', 1]);
  });

  test('a renewed sign-in is used by all, and renewed only once', async () => {
    await ready();
    const { lock } = require('../services/integrations/secretBox');
    await mongoose.connection.db.collection('integrationconnections').updateOne({ _id: new mongoose.Types.ObjectId(saved._id) }, { $set: { 'secrets.accessUntil.box': lock('0', `${saved._id}:accessUntil`) } });
    const all = await Promise.all([1, 2, 3].map(() => as(place.admin, 'GET', `/api/integrations/connections/${saved._id}/accounts`)));
    assert.deepEqual([all.map((r) => r.status), outside.tokens], [[200, 200, 200], 2]);
  });
});
