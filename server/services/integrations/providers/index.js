// Every provider DineXis can work with. Adding one means adding a file here;
// the services only know the kinds: payment, fiscal, accounting, ai.
//
//   secrets, settings   what the owner enters
//   perBranch           each branch has its own account
//   test(context)       a harmless real request -> { message }
//   missing(connection) what else is needed before it can be switched on
const catalogue = Object.fromEntries([
  require('./safepay'), require('./pra'), require('./xero'), require('./claude'),
].map((provider) => [provider.key, provider]));

module.exports = { catalogue };
