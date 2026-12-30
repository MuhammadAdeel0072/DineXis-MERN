// The outside services, played by a server on this computer. It answers in the
// form their documentation describes, checks credentials the way they would, and
// can be told to misbehave. Only tests use it: `connect()` points the provider
// files here, and realServer.js blocks every address beyond this computer.
const http = require('node:http');
const crypto = require('node:crypto');
const safepay = require('../../services/integrations/providers/safepay');
const pra = require('../../services/integrations/providers/pra');
const xero = require('../../services/integrations/providers/xero');
const claude = require('../../services/integrations/providers/claude');

const KEYS = {
  safepay: { publicKey: 'sec_public-key-for-tests', secretKey: 'safepay-secret-for-tests', webhookSecret: 'webhook-secret-for-tests' },
  pra: { token: 'pra-token-for-tests' },
  xero: { clientId: 'xero-client-for-tests', clientSecret: 'xero-secret-for-tests' },
  claude: { apiKey: 'claude-key-for-tests' },
};
const outside = { KEYS };

const reset = () => Object.assign(outside, {
  requests: [], // { method, path, body, headers }
  trouble: [], // (request) => 'hang' | { status, body } | undefined, looked at first
  trackers: new Map(), bills: [], praAnswer: null,
  journals: [], accounts: [['200', 'Sales'], ['820', 'Sales tax'], ['090', 'Till'], ['310', 'Food'], ['801', 'Suppliers'], ['860', 'Differences'], ['489', 'Phone'], ['600', 'Clearing']],
  tokens: 0, refresh: null, organisations: [{ tenantId: 'org-1', tenantType: 'ORGANISATION', tenantName: 'Demo Company' }],
  answer: { summary: 'Sales went up.', points: ['Rs 500 was sold.'], suggestions: [{ title: 'Look at the menu', why: 'One dish sells most.', page: 'menu' }], unknown: [] }, questions: [], stopReason: 'end_turn',
});
reset();

const money = (amount) => ({ currency: 'PKR', amount });
const trackerView = (t) => ({
  token: t.token, environment: t.environment, state: t.state, client: t.client, metadata: { order_id: t.reference }, purchase_totals: { quote_amount: money(t.asked) },
  ...(t.paid && { charge: { amount: money(t.paid), fees: money(Math.round(t.paid * 0.03)), net: money(t.paid - Math.round(t.paid * 0.03)), balance: money(t.paid - t.refunded) }, payment_method: { scheme: 'Visa', last_four: '4242' } }),
});

const answerSafepay = (path, { method, headers, body }) => {
  const secret = headers['x-sfpy-merchant-secret'] === KEYS.safepay.secretKey;
  if (path === '/client/passport/v1/token') return secret ? { data: 'a-short-token' } : [401, { status: { errors: ['Unauthorized'] } }];
  if (path === '/order/payments/v3/' && method === 'POST') {
    if (!secret || body.merchant_api_key !== KEYS.safepay.publicKey) return [401, { status: { errors: ['Unauthorized'] } }];
    const token = `track_${crypto.randomUUID()}`;
    const t = { token, environment: outside.environment, state: 'TRACKER_STARTED', client: body.merchant_api_key, reference: body.metadata.order_id, asked: body.amount, refunded: 0 };
    outside.trackers.set(token, t);
    return { data: { tracker: trackerView(t) } };
  }
  const [, refunded] = /^\/order\/payments\/v3\/(track_[\w-]+)\/refund$/.exec(path) || [];
  if (refunded) {
    const t = outside.trackers.get(refunded);
    if (headers.authorization !== 'Bearer a-short-token') return [401, {}];
    if (!t?.paid || body.amount > t.paid - t.refunded) return [400, { status: { errors: ['Refund amount exceeds the balance'] } }];
    t.refunded += body.amount;
    t.state = t.refunded === t.paid ? 'TRACKER_REFUNDED' : 'TRACKER_PARTIAL_REFUND';
    return { data: { tracker: trackerView(t) } };
  }
  const [, looked] = /^\/reporter\/api\/v1\/payments\/(track_[\w-]+)$/.exec(path) || [];
  const t = looked && outside.trackers.get(looked);
  return t ? { data: trackerView(t) } : [404, {}];
};
const answerPra = ({ headers, body }) => {
  if (headers.authorization !== `Bearer ${KEYS.pra.token}`) return [401, { Message: 'Authorization has been denied for this request.' }];
  if (outside.praAnswer) return outside.praAnswer(body);
  const number = `5${String(outside.bills.length + 1).padStart(12, '0')}`;
  outside.bills.push(body);
  return { InvoiceNumber: number, Code: '100', Response: 'Invoice received successfully', Errors: null };
};
const answerXero = (path, query, { method, headers, body, form }) => {
  if (path === '/connect/token') {
    if (headers.authorization !== `Basic ${Buffer.from(`${KEYS.xero.clientId}:${KEYS.xero.clientSecret}`).toString('base64')}`) return [401, { error: 'invalid_client' }];
    if (form.grant_type === 'authorization_code' ? form.code !== 'good-code' : form.refresh_token !== outside.refresh) return [400, { error: 'invalid_grant' }];
    outside.tokens += 1;
    outside.refresh = `refresh-${outside.tokens}`;
    return { access_token: `access-${outside.tokens}`, refresh_token: outside.refresh, expires_in: 1800 };
  }
  if (headers.authorization !== `Bearer access-${outside.tokens}`) return [401, { Detail: 'TokenExpired' }];
  if (path === '/connections') return outside.organisations;
  if (headers['xero-tenant-id'] !== 'org-1') return [403, { Detail: 'AuthenticationUnsuccessful' }];
  if (path === '/api.xro/2.0/Accounts') return { Accounts: [...outside.accounts.map(([Code, Name]) => ({ Code, Name, Status: 'ACTIVE', Type: 'CURRENT', Class: 'ASSET' })), { Code: '010', Name: 'Bank', Status: 'ACTIVE', Type: 'BANK' }] };
  if (path === '/api.xro/2.0/ManualJournals' && method === 'POST') {
    const sum = body.JournalLines.reduce((s, l) => s + Math.round(l.LineAmount * 100), 0);
    if (sum) return [400, { Elements: [{ ValidationErrors: [{ Message: 'The total debits must equal total credits' }] }] }];
    const kept = { ...body, ManualJournalID: crypto.randomUUID() };
    outside.journals.push(kept);
    return { ManualJournals: [kept] };
  }
  if (path === '/api.xro/2.0/ManualJournals') {
    const [, y, m, d] = /DateTime\((\d+),(\d+),(\d+)\)/.exec(query.get('where'));
    const day = [y, m.padStart(2, '0'), d.padStart(2, '0')].join('-');
    return { ManualJournals: outside.journals.filter((j) => j.Date === day).map(({ JournalLines, ...j }) => j) };
  }
  const one = outside.journals.find((j) => path.endsWith(j.ManualJournalID));
  return one ? { ManualJournals: [one] } : [404, {}];
};
const answerClaude = (path, { headers, body }) => {
  if (headers.authorization !== `Bearer ${KEYS.claude.apiKey}`) return [401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }];
  if (path.startsWith('/v1/models/')) return { id: 'claude-opus-5-6', type: 'model', display_name: 'Claude Opus 5.6', created_at: '2026-01-01T00:00:00Z' };
  outside.questions.push(body);
  return { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(outside.answer) }], stop_reason: outside.stopReason, usage: { input_tokens: 900, output_tokens: 200 } };
};

/** What Safepay's own page would do when the customer pays. */
const pay = (token, { amount, state = 'TRACKER_ENDED' } = {}) => {
  const t = outside.trackers.get(token);
  Object.assign(t, { paid: amount ?? t.asked, state });
  return t;
};
/** A signed message from Safepay: { body, headers }. */
const message = (tracker, { type = 'payment.succeeded', token = crypto.randomUUID(), secret = KEYS.safepay.webhookSecret } = {}) => {
  const body = JSON.stringify({ token, type, data: { tracker } });
  return { body, headers: { 'content-type': 'application/json', 'x-sfpy-signature': crypto.createHmac('sha512', secret).update(body).digest('hex') } };
};

// The pages where a person pays or signs in, for the browser tests.
const page = (url) => {
  const back = (address, extra = {}) => { const to = new URL(address); for (const [k, v] of Object.entries(extra)) to.searchParams.set(k, v); return to.href.replaceAll('&', '&amp;'); };
  const q = url.searchParams;
  if (url.pathname === '/checkout/') return `<h1>Stand-in payment page</h1><form method="post" action="/checkout/paid?tracker=${q.get('tracker')}&amp;back=${encodeURIComponent(q.get('redirect_url'))}"><button>Pay</button></form><a href="${back(q.get('cancel_url'))}">Cancel</a>`;
  if (url.pathname.startsWith('/login/')) return `<h1>Stand-in sign-in page</h1><a href="${back(q.get('redirect_uri'), { code: 'good-code', state: q.get('state') })}">Allow</a>`;
  return null;
};

let server;
const connect = async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      const url = new URL(req.url, 'http://local');
      const html = page(url);
      if (html) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); return; }
      if (url.pathname === '/checkout/paid') { pay(url.searchParams.get('tracker')); res.writeHead(303, { location: url.searchParams.get('back') }); res.end(); return; }
      const [, who, rest] = /^\/(\w+)(\/.*)$/.exec(url.pathname) || [];
      const json = /json/.test(req.headers['content-type'] || '') && raw;
      const request = { who, method: req.method, path: rest, headers: req.headers, body: json ? JSON.parse(raw) : undefined, form: json ? undefined : Object.fromEntries(new URLSearchParams(raw)) };
      outside.requests.push(request);
      let answer;
      for (const rule of outside.trouble) answer ??= rule(request);
      const carriedOut = answer === 'lost'; // it does what was asked, but the answer never comes
      if (answer === 'hang') { req.socket.destroy(); return; }
      if (!answer || carriedOut) {
        const real = who === 'safepay' ? answerSafepay(rest, request) : who === 'pra' ? answerPra(request) : who === 'xero' ? answerXero(rest, url.searchParams, request) : who === 'claude' ? answerClaude(rest, request) : [404, {}];
        if (carriedOut) { req.socket.destroy(); return; }
        answer = Array.isArray(real) && typeof real[0] === 'number' ? { status: real[0], body: real[1] } : { status: 200, body: real };
      }
      res.writeHead(answer.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer.body ?? {}));
    });
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const place of Object.values(safepay.HOSTS)) Object.assign(place, { api: `${base}/safepay`, checkout: `${base}/checkout/` });
  for (const place of Object.values(pra.HOSTS)) place.post = `${base}/pra/post`;
  Object.assign(xero.HOSTS, { login: `${base}/login`, identity: `${base}/xero`, api: `${base}/xero` });
  claude.OPTIONS.baseURL = `${base}/claude`;
  return base;
};
const disconnect = () => { server.closeAllConnections(); server.close(); };

module.exports = Object.assign(outside, { reset, connect, disconnect, pay, message });
