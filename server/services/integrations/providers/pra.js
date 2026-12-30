// Punjab Revenue Authority, e-IMS, over the internet ("cloud" mode). Written
// from PRA's own Technical Specification for POS integration, version 1.2:
//   https://e.pra.punjab.gov.pk/public/eims.xhtml
// Only answer code 100 with an invoice number means PRA has the bill.
const { callProvider, ProviderError, clean } = require('../providerCall');

const HOSTS = {
  sandbox: { post: 'https://ims.pral.com.pk/ims/sandbox/api/Live/PostData' },
  production: { post: 'https://ims.pral.com.pk/ims/production/api/Live/PostData' },
};
const VERIFY = 'https://reg.pra.punjab.gov.pk/IMSFiscalReport/SearchPOSInvoice_Report.aspx';
const PCT = { pattern: '^\\d{4}\\.?\\d{4}$', patternHelp: 'a PCT code has 8 digits' };

/** -> PRA's own invoice number. Never a number of ours. */
const submit = async ({ environment, secrets }, invoice) => {
  const answer = await callProvider('PRA', HOSTS[environment].post, {
    method: 'POST', headers: { authorization: `Bearer ${secrets.token}` }, json: invoice, timeout: 30000, secrets: [secrets.token],
  });
  const code = String(answer.Code ?? '');
  const number = String(answer.InvoiceNumber ?? '').trim();
  if (code === '100' && number && !/^not available$/i.test(number)) return { number, code, said: clean(answer.Response) };
  if (!code) throw new ProviderError('unknown', 'PRA sent an answer without a code');
  const why = clean([answer.Response, ...[answer.Errors].flat()].filter((x) => typeof x === 'string').join('. '), [secrets.token]);
  throw new ProviderError(code === '100' ? 'unknown' : 'final', `PRA answered with code ${code}${why ? `: ${why}` : ''}`);
};

module.exports = {
  key: 'pra', kind: 'fiscal', name: 'PRA e-IMS (Punjab)', environments: ['sandbox', 'production'], perBranch: true, untestable: true,
  about: 'Sends every paid bill to the Punjab Revenue Authority and prints its invoice number on the receipt.',
  docs: 'https://e.pra.punjab.gov.pk/public/eims.xhtml',
  secrets: [{ key: 'token', label: 'Access token', help: 'Live: on the POS Registration screen, under POS Details. Sandbox: in PRA’s specification.' }],
  settings: [
    { key: 'posId', label: 'POS ID', type: 'text', required: true, pattern: '^\\d{1,12}$', patternHelp: 'only digits', help: 'PRA gives one for every counter you register. For the sandbox, choose Generate Test POS.' },
    { key: 'pctCode', label: 'PCT code for your dishes', type: 'text', required: true, ...PCT, help: 'From the Second Schedule of the Punjab Sales Tax on Services Act. Ask your tax adviser.' },
    { key: 'wallets', label: 'Wallet and bank transfers are reported as', type: 'choice', options: [{ value: '1', label: 'Cash' }, { value: '2', label: 'Card' }], help: 'PRA’s document has no choice for wallets. Until you choose, those bills are held.' },
    { key: 'delivery', label: 'Delivery fee', type: 'choice', options: [{ value: 'leave_out', label: 'Leave it out' }, { value: 'item', label: 'Report it as an untaxed item' }], help: 'PRA’s document does not say. Until you choose, bills with a delivery fee are held.' },
    { key: 'partRefunds', label: 'When a part of a bill is refunded', type: 'choice', options: [{ value: 'credit', label: 'Send a credit invoice for that part' }], help: 'PRA describes credit invoices for the same amount only. Until you choose, they are held.' },
    { key: 'mixedRates', label: 'Bills paid in two ways with different tax', type: 'choice', options: [{ value: 'average', label: 'Send with the average rate' }], help: 'PRA’s document has one rate for each dish. Until you choose, they are held.' },
  ],
  // PRA has no question that does not create an invoice, so nothing is claimed.
  test: async (context) => {
    if (!context.secrets.token) throw new ProviderError('final', 'Enter the access token first');
    return { state: 'untested', message: 'PRA offers no way to test without sending a bill. The first real bill shows whether it works.' };
  },
  fiscal: { submit, verifyUrl: (number) => `${VERIFY}?PRAInvNo=${encodeURIComponent(number)}` },
  PCT,
  HOSTS,
};
