// Xero, through its Accounting API and OAuth 2.0:
//   https://developer.xero.com/documentation/guides/oauth2/auth-flow/
//   https://developer.xero.com/documentation/api/accounting/manualjournals
// Xero's own protection against repeats lasts six minutes, so before sending
// again we look for the entry by its text.
const { callProvider, ProviderError } = require('../providerCall');
const { httpError } = require('../../httpError');

const HOSTS = { login: 'https://login.xero.com', identity: 'https://identity.xero.com', api: 'https://api.xero.com' };
const SCOPES = 'offline_access accounting.manualjournals accounting.settings.read';

const askToken = ({ secrets }, form) => callProvider('Xero', `${HOSTS.identity}/connect/token`, {
  method: 'POST', reads: false, form,
  headers: { authorization: `Basic ${Buffer.from(`${secrets.clientId}:${secrets.clientSecret}`).toString('base64')}` },
  secrets: [secrets.clientSecret, form.refresh_token, form.code],
});
const tokensOf = (answer) => {
  if (!answer.access_token || !answer.refresh_token) throw new ProviderError('final', 'Xero did not give access. Sign in again.');
  return { accessToken: answer.access_token, accessUntil: String(Date.now() + (Number(answer.expires_in) || 1800) * 1000), refreshToken: answer.refresh_token };
};

const signInUrl = ({ secrets }, { state, returnUrl }) => `${HOSTS.login}/identity/connect/authorize?${new URLSearchParams({
  response_type: 'code', client_id: secrets.clientId, redirect_uri: returnUrl, scope: SCOPES, state,
})}`;

/** After the owner agreed at Xero: the tokens, and the one organisation. */
const signedIn = async (context, { code, returnUrl }) => {
  const tokens = tokensOf(await askToken(context, { grant_type: 'authorization_code', code, redirect_uri: returnUrl }));
  const list = await callProvider('Xero', `${HOSTS.api}/connections`, { headers: { authorization: `Bearer ${tokens.accessToken}` }, secrets: [tokens.accessToken] });
  const organisations = (Array.isArray(list) ? list : []).filter((c) => c.tenantType === 'ORGANISATION');
  if (organisations.length !== 1) throw httpError(409, organisations.length ? 'Choose only one organisation at Xero' : 'No organisation was chosen at Xero');
  return { tokens, organisation: { id: organisations[0].tenantId, name: organisations[0].tenantName } };
};

// A refresh token works once, so only one process may use it at a time.
const accessToken = async (context) => {
  const Connection = require('../../../models/IntegrationConnection');
  const { contextOf } = require('../connections');
  for (let tries = 0; tries < 20; tries += 1) {
    const { connection } = context;
    if (!context.secrets.refreshToken) throw new ProviderError('final', 'Sign in to Xero first');
    if (Number(context.secrets.accessUntil) > Date.now() + 60000) return context.secrets.accessToken;
    const mine = await Connection.findOneAndUpdate({ _id: connection._id, $or: [{ renewing: null }, { renewing: { $lt: new Date(Date.now() - 60000) } }] }, { $set: { renewing: new Date() } }, { returnDocument: 'after' });
    if (mine) {
      try {
        context = contextOf(mine);
        if (Number(context.secrets.accessUntil) > Date.now() + 60000) return context.secrets.accessToken;
        const tokens = tokensOf(await askToken(context, { grant_type: 'refresh_token', refresh_token: context.secrets.refreshToken }));
        await context.keepSecrets(tokens);
        return tokens.accessToken;
      } catch (error) {
        // Nothing was entered at Xero yet, so asking again does no harm.
        if (error.kind === 'unknown') throw new ProviderError('temporary', error.message);
        throw error;
      } finally {
        await Connection.updateOne({ _id: connection._id }, { $unset: { renewing: 1 } });
      }
    }
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    context = contextOf(await Connection.findById(connection._id));
  }
  throw new ProviderError('temporary', 'The Xero sign-in is being renewed');
};

const call = async (context, path, options = {}) => {
  const token = await accessToken(context);
  const organisation = context.settings.organisationId;
  if (!organisation) throw new ProviderError('final', 'Sign in to Xero first');
  return callProvider('Xero', `${HOSTS.api}/api.xro/2.0/${path}`, { ...options, headers: { authorization: `Bearer ${token}`, 'xero-tenant-id': organisation, ...options.headers }, secrets: [token] });
};

/** Accounts that entries may use: Xero refuses bank and system accounts. */
const listAccounts = async (context) => {
  const { Accounts } = await call(context, 'Accounts');
  if (!Array.isArray(Accounts)) throw new ProviderError('temporary', 'Xero sent an answer we cannot read');
  return Accounts.filter((a) => a.Status === 'ACTIVE' && a.Code && a.Type !== 'BANK' && !a.SystemAccount).map((a) => ({ code: a.Code, name: a.Name, type: a.Class || a.Type }));
};

const viewEntry = (j) => ({ id: j.ManualJournalID, status: j.Status, lines: j.JournalLines?.map((l) => ({ account: l.AccountCode, amount: l.LineAmount })) });

const findEntry = async (context, { day, text }) => {
  const [y, m, d] = day.split('-').map(Number);
  const where = encodeURIComponent(`Date==DateTime(${y},${m},${d})`);
  for (let page = 1; page <= 10; page += 1) {
    const { ManualJournals = [] } = await call(context, `ManualJournals?where=${where}&page=${page}`);
    const found = ManualJournals.find((j) => j.Narration === text && !['DELETED', 'VOIDED'].includes(j.Status));
    if (found) return viewEntry(found);
    if (ManualJournals.length < 100) return null;
  }
  throw new ProviderError('temporary', 'Too many Xero entries on this day to be sure');
};
const readEntry = async (context, id) => {
  const { ManualJournals } = await call(context, `ManualJournals/${encodeURIComponent(id)}`);
  if (!ManualJournals?.[0]) throw new ProviderError('final', 'Xero no longer has this entry');
  return viewEntry(ManualJournals[0]);
};
/** `lines`: { account, amount, text }, debits positive. They add up to nothing. */
const postEntry = async (context, { day, text, lines, key }) => {
  const { ManualJournals } = await call(context, 'ManualJournals', {
    method: 'POST', reads: false, headers: { 'idempotency-key': key },
    json: {
      Narration: text, Date: day, Status: context.settings.posting === 'posted' ? 'POSTED' : 'DRAFT', LineAmountTypes: 'NoTax',
      JournalLines: lines.map((l) => ({ AccountCode: l.account, LineAmount: l.amount, Description: l.text, TaxType: 'NONE' })),
    },
  });
  if (!ManualJournals?.[0]?.ManualJournalID) throw new ProviderError('unknown', 'Xero did not say whether it kept the entry');
  return viewEntry(ManualJournals[0]);
};

module.exports = {
  key: 'xero', kind: 'accounting', name: 'Xero', environments: ['sandbox', 'production'], needsPublicUrl: true, signIn: true,
  about: 'Sends one summary of each closed day to your books: sales, tax, expenses and supplier bills.',
  docs: 'https://developer.xero.com/documentation/',
  sandboxNote: 'Xero has no separate sandbox: sign in and choose its Demo Company.',
  secrets: [
    { key: 'clientId', label: 'Client ID', help: 'At developer.xero.com, My Apps: create a web app.' },
    { key: 'clientSecret', label: 'Client secret', help: 'In the same place, under Configuration.' },
  ],
  settings: [
    { key: 'posting', label: 'New entries are', type: 'choice', options: [{ value: 'draft', label: 'Drafts for your accountant to approve' }, { value: 'posted', label: 'Posted at once' }], help: 'Drafts if left empty.' },
    { key: 'from', label: 'First day to send', type: 'text', required: true, pattern: '^\\d{4}-\\d\\d-\\d\\d$', patternHelp: 'enter a date', date: true, help: 'Earlier days are never sent.' },
  ],
  missing: (connection) => [
    ...(connection.secrets?.get('refreshToken') ? [] : ['Sign in to Xero']),
    ...require('../../accountingRules').missingAccounts(connection.settings?.accounts),
  ],
  test: async (context) => ({ message: `Xero answered. ${(await listAccounts(context)).length} accounts can be used.` }),
  accounting: { signInUrl, signedIn, listAccounts, findEntry, readEntry, postEntry },
  HOSTS,
};
