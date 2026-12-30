// Safepay hosted checkout. Written from its official documentation:
//   https://safepay-docs.netlify.app/build-your-integration/express-checkout
//   .../concepts/fetch-tracker, /concepts/tracker-states, /concepts/money
//   .../modify-payments/refund, /developers/webhooks/verify-hmac-signatures
// Amounts there are in paisa. Safepay calls one payment a "tracker".
const crypto = require('node:crypto');
const { callProvider, ProviderError } = require('../providerCall');

const HOSTS = {
  sandbox: { api: 'https://sandbox.api.getsafepay.com', checkout: 'https://sandbox.api.getsafepay.com/embedded/' },
  production: { api: 'https://api.getsafepay.com', checkout: 'https://getsafepay.com/embedded/' },
};
const TRACKER = /^track_[\w-]{8,80}$/;

const call = ({ environment, secrets }, path, options = {}) => callProvider('Safepay', HOSTS[environment].api + path, {
  ...options,
  headers: options.headers || { 'X-SFPY-MERCHANT-SECRET': secrets.secretKey },
  secrets: [secrets.secretKey, secrets.publicKey, secrets.webhookSecret],
});
const unreadable = (kind) => new ProviderError(kind, 'Safepay sent an answer we cannot read');

/** A short-lived token, for the checkout page and for refunds. */
const makeToken = async (context) => {
  const { data } = await call(context, '/client/passport/v1/token', { method: 'POST', reads: true });
  if (typeof data !== 'string' || !data) throw unreadable('temporary');
  return data;
};

const toPaisa = (rupees) => Math.round(rupees * 100);
const toRupees = (paisa) => (Number.isFinite(paisa) ? Math.round(paisa) / 100 : undefined);

const createPayment = async (context, { amount, reference }) => {
  const { data } = await call(context, '/order/payments/v3/', {
    method: 'POST',
    reads: true, // one that is lost can never be paid: nobody has its address
    json: {
      merchant_api_key: context.secrets.publicKey, intent: 'CYBERSOURCE', mode: 'payment', entry_mode: 'raw',
      currency: 'PKR', amount: toPaisa(amount), metadata: { source: 'dinexis', order_id: reference }, include_fees: false,
    },
  });
  const tracker = data?.tracker;
  if (!TRACKER.test(tracker?.token || '')) throw unreadable('temporary');
  if (tracker.environment && tracker.environment !== context.environment) throw new ProviderError('final', 'These keys belong to the other Safepay environment');
  return tracker.token;
};

const checkoutUrl = async (context, { tracker, returnUrl, cancelUrl }) => {
  const query = new URLSearchParams({
    environment: context.environment, tracker, tbt: await makeToken(context), source: 'hosted', redirect_url: returnUrl, cancel_url: cancelUrl,
  });
  return `${HOSTS[context.environment].checkout}?${query}`;
};

const STATES = {
  TRACKER_ENDED: 'paid', TRACKER_PARTIAL_REFUND: 'paid', TRACKER_REFUNDED: 'paid', TRACKER_DISPUTED: 'paid',
  TRACKER_CANCELLED: 'cancelled', TRACKER_EXPIRED: 'expired', TRACKER_VOIDED: 'reversed', TRACKER_REVERSED: 'reversed',
};

/** What Safepay says about a payment now. Only this decides that it was paid. */
const lookUp = async (context, token) => {
  if (!TRACKER.test(token)) throw new ProviderError('final', 'This is not a Safepay payment');
  const { data } = await call(context, `/reporter/api/v1/payments/${token}`);
  const tracker = data?.tracker || data; // the documentation shows both forms
  if (tracker?.token !== token || typeof tracker.state !== 'string') throw unreadable('temporary');
  const owner = typeof tracker.client === 'string' ? tracker.client : tracker.client?.api_key;
  const charge = tracker.charge || {};
  const money = charge.amount || tracker.purchase_totals?.quote_amount || {};
  const reference = tracker.metadata?.order_id;
  return {
    state: STATES[tracker.state] || 'open', providerState: tracker.state, environment: tracker.environment, isOurs: !owner || owner === context.secrets.publicKey,
    reference: typeof reference === 'object' ? reference?.value : reference,
    amount: toRupees(money.amount), currency: money.currency, fee: toRupees(charge.fees?.amount), net: toRupees(charge.net?.amount),
    balance: toRupees(charge.balance?.amount), disputed: tracker.state === 'TRACKER_DISPUTED',
    card: tracker.payment_method?.last_four && `${tracker.payment_method.scheme || 'Card'} ${tracker.payment_method.last_four}`,
  };
};

/** Give money back. No answer means "unknown": look at the balance first. */
const refund = async (context, { tracker, amount }) => {
  const token = await makeToken(context);
  const { data } = await call(context, `/order/payments/v3/${tracker}/refund`, {
    method: 'POST', headers: { authorization: `Bearer ${token}` }, json: { currency: 'PKR', amount: toPaisa(amount) },
  });
  const state = data?.tracker?.state;
  if (data?.tracker?.token !== tracker || !['TRACKER_REFUNDED', 'TRACKER_PARTIAL_REFUND'].includes(state)) throw unreadable('unknown');
};

// Payments are sent for settlement at 1:00 PM each day (Pakistan time, UTC+5);
// Safepay accepts a refund after that. A few minutes later, to be sure.
const refundFrom = (paidAt) => {
  const cut = new Date(paidAt);
  cut.setUTCHours(8, 10, 0, 0);
  const onePm = cut.getTime() - 10 * 60000;
  return new Date(paidAt.getTime() < onePm ? cut.getTime() : cut.getTime() + 24 * 3600000);
};

const sameText = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

module.exports = {
  key: 'safepay', kind: 'payment', name: 'Safepay', environments: ['sandbox', 'production'], needsPublicUrl: true,
  about: 'Customers pay online by card or bank app, on Safepay’s own page.',
  docs: 'https://safepay-docs.netlify.app/',
  secrets: [
    { key: 'publicKey', label: 'Public API key', help: 'Starts with sec_. In the Safepay dashboard: Developers, API.' },
    { key: 'secretKey', label: 'Secret key', help: 'In the same place, below the public key.' },
    { key: 'webhookSecret', label: 'Webhook shared secret', help: 'In the Safepay dashboard: Developers, Endpoints, View shared secret.' },
  ],
  settings: [
    { key: 'minutes', label: 'Minutes to pay', type: 'number', min: 15, max: 180, help: 'An online order that is not paid by then is cancelled. 45 if left empty.' },
  ],
  test: async (context) => {
    if (!context.secrets.secretKey) throw new ProviderError('final', 'Enter the secret key first');
    await makeToken(context);
    return { message: 'Safepay accepted the secret key. Make a test payment to check the public key and the webhook.' };
  },
  webhook: {
    isGenuine: (raw, headers, { secrets }) => {
      const given = String(headers['x-sfpy-signature'] || '').toLowerCase();
      if (!secrets.webhookSecret || !/^[0-9a-f]{128}$/.test(given)) return false;
      const sign = (bytes) => crypto.createHmac('sha512', secrets.webhookSecret).update(bytes).digest('hex');
      if (sameText(sign(raw), given)) return true;
      // Safepay signs the JSON text without spaces; what arrives may have them.
      try { return sameText(sign(Buffer.from(JSON.stringify(JSON.parse(raw)))), given); } catch { return false; }
    },
    read: (raw) => {
      let event;
      try { event = JSON.parse(raw); } catch { return null; }
      if (typeof event?.token !== 'string' || typeof event.type !== 'string') return null;
      const tracker = event.data?.tracker;
      return { id: event.token.slice(0, 100), type: event.type.slice(0, 60), subject: TRACKER.test(tracker || '') ? tracker : undefined };
    },
  },
  payment: { createPayment, checkoutUrl, lookUp, refund, refundFrom },
  beforeEnable: async (connection) => {
    const { httpError } = require('../../httpError');
    if (connection.environment === 'sandbox') throw httpError(409, 'The sandbox is only for test payments. Customers pay with the live account.');
    const { taxRates } = await require('../../settingsService').getSettings();
    if (await require('../../taxService').hasRates() && taxRates.Online === undefined) throw httpError(409, 'Enter the tax rate for online payments in Settings first');
  },
  HOSTS,
};
