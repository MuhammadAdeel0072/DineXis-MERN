const PaymentConfig = require('../models/PaymentConfig');
const { httpError } = require('./httpError');
const { ONLINE } = require('./paymentRules');

// Earlier versions filled in these made-up accounts. Nobody owns them, so
// they count as "not set" and are never shown to customers.
const PLACEHOLDERS = {
  easypaisaNumber: '03001234567', jazzcashNumber: '03007654321', bankAccount: '1234567890123456',
};
const FIELDS = ['easypaisaNumber', 'jazzcashNumber', 'bankAccount', 'accountTitle', 'bankName'];

const getAccounts = async () => {
  const saved = await PaymentConfig.findOne();
  const accounts = Object.fromEntries(FIELDS.map((field) => [field, saved?.[field]?.trim() || '']));
  for (const [field, fake] of Object.entries(PLACEHOLDERS)) if (accounts[field] === fake) accounts[field] = '';
  if (!accounts.bankAccount) { accounts.accountTitle = ''; accounts.bankName = ''; }
  return accounts;
};

// `online`: only a customer can pay on the provider's page, not the counter.
const assertMethodAvailable = async (method, { online = false } = {}) => {
  if (method === ONLINE) {
    if (!online) throw httpError(400, 'Only a customer can pay online, with their own order');
    return require('./onlinePaymentService').assertAvailable(); // loaded late: it needs the orders
  }
  const field = { EasyPaisa: 'easypaisaNumber', JazzCash: 'jazzcashNumber', Bank: 'bankAccount' }[method];
  if (field && !(await getAccounts())[field]) {
    throw httpError(400, `${method} is not available at the moment. Please choose another payment method.`);
  }
  return undefined;
};

module.exports = { getAccounts, assertMethodAvailable, FIELDS };
