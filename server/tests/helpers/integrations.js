// Shared by the integration tests: a restaurant, the outside services, and the
// steps an owner takes in the management centre.
const outside = require('./outside');
const kitchen = require('./restaurant');

const { as, ok } = kitchen;
const worker = () => require('../../services/integrations/worker');
/** Do everything that is due, and what follows from it. `later`: as if that much time had passed. */
const work = async (later = 0) => {
  const { runDue } = require('../../services/integrations/jobs');
  worker();
  const Job = require('../../models/IntegrationJob');
  if (later) await Job.updateMany({ status: { $in: ['waiting', 'unknown'] }, nextAt: { $exists: true } }, [{ $set: { nextAt: { $subtract: ['$nextAt', later] } } }], { updatePipeline: true });
  return runDue({ until: Date.now() + 20000 });
};
const jobs = (filter = {}) => require('../../models/IntegrationJob').find(filter).sort({ _id: 1 }).lean();

const connection = (place, body) => ok(as(place.admin, 'PUT', '/api/integrations/connections', body));
const test = (place, id) => ok(as(place.admin, 'POST', `/api/integrations/connections/${id}/test`));
const enable = (place, id, enabled = true) => as(place.admin, 'PUT', `/api/integrations/connections/${id}/enabled`, { enabled });

const useSafepay = async (place, { environment = 'production' } = {}) => {
  outside.environment = environment;
  const saved = await connection(place, { provider: 'safepay', environment, secrets: outside.KEYS.safepay });
  await test(place, saved._id);
  if (environment === 'production') await ok(enable(place, saved._id));
  return saved;
};
const PRA = { posId: '900001', pctCode: '98010000' };
const usePra = async (place, settings = {}, fields = {}) => {
  const saved = await connection(place, { provider: 'pra', environment: 'sandbox', secrets: outside.KEYS.pra, settings: { ...PRA, ...settings }, ...fields });
  await ok(enable(place, saved._id));
  return saved;
};

module.exports = { ...kitchen, outside, work, jobs, connection, test, enable, useSafepay, usePra, worker };
