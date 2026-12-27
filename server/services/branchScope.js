// Which branch the running request may touch. Models that belong to a branch
// use `byBranch`, so every query is limited here and none can forget it.
//
//   undefined  all branches: customers, the owner, scheduled jobs
//   null       the main branch, which records without a branch belong to
//   an id      one other branch
const { AsyncLocalStorage } = require('node:async_hooks');

const scope = new AsyncLocalStorage();

/** Run `work` for one branch. A query it returns also runs inside. */
const inBranch = (branch, work) => scope.run({ branch }, async () => work());
/** The same for the rest of a request. */
const continueIn = (branch, next) => scope.run({ branch }, next);
const currentBranch = () => scope.getStore()?.branch;
const sameBranch = (a, b) => String(a || '') === String(b || '');

const byBranch = (schema) => {
  schema.pre(/^(find|count|distinct|update|delete|replace)/, function () {
    if (typeof this.getFilter !== 'function') return; // a document, already found
    const branch = currentBranch();
    if (branch !== undefined && !('branch' in this.getFilter())) this.where({ branch });
  });
  schema.pre('aggregate', function () {
    const branch = currentBranch();
    if (branch !== undefined) this.pipeline().unshift({ $match: { branch } });
  });
  schema.pre('validate', function () {
    if (this.isNew && this.branch === undefined && currentBranch()) this.branch = currentBranch();
  });
};

module.exports = { byBranch, inBranch, continueIn, currentBranch, sameBranch };
