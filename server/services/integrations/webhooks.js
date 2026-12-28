// Messages from providers: check who sent it, keep it, answer, act later.
const WebhookEvent = require('../../models/WebhookEvent');
const Connection = require('../../models/IntegrationConnection');
const { catalogue } = require('./providers');
const { contextOf } = require('./connections');
const { runInTransaction } = require('../transaction');
const { plan, handle } = require('./jobs');

// provider kind -> (event) => text about what was done. Set by the services.
const actions = {};
const onEvent = (kind, action) => { actions[kind] = action; };

/** Returns the answer to give. `raw` is the body exactly as it arrived. */
const receive = async (key, raw, headers) => {
  const provider = catalogue[key];
  if (!provider?.webhook || !Buffer.isBuffer(raw) || !raw.length) return 404;
  let last;
  for (const connection of await Connection.find({ provider: key })) {
    let context;
    try { context = contextOf(connection); } catch { continue; } // saved with another key
    if (!provider.webhook.isGenuine(raw, headers, context)) { last = connection; continue; }
    const event = provider.webhook.read(raw, context);
    if (!event) return 400;
    await runInTransaction(async () => {
      const seen = await WebhookEvent.findOneAndUpdate({ provider: key, eventId: event.id }, {
        $setOnInsert: { connection: connection._id, environment: connection.environment, type: event.type, subject: event.subject },
        $inc: { deliveries: 1 },
      }, { upsert: true, returnDocument: 'before', setDefaultsOnInsert: false });
      if (seen) return;
      const saved = await WebhookEvent.findOneAndUpdate({ provider: key, eventId: event.id }, { $set: { status: 'received' } }, { returnDocument: 'after' });
      await plan('webhook.act', { key: `${key}:${event.id}`, title: `${provider.name} message: ${event.type}`, connection, entityId: saved._id });
    });
    await Connection.updateOne({ _id: connection._id }, { $set: { 'webhooks.lastAt': new Date() } });
    return 200;
  }
  // Count it, so that a wrong secret is noticed. The message itself is not kept.
  if (last) await Connection.updateOne({ _id: last._id }, { $inc: { 'webhooks.refused': 1 }, $set: { 'webhooks.lastRefusedAt': new Date() } });
  return 401;
};

handle('webhook.act', {
  evenWhenOff: true, // money that arrived is recorded in any case
  canCheck: true,
  run: async (job) => {
    const event = await WebhookEvent.findById(job.entityId);
    if (!event || event.status !== 'received') return { result: 'Already handled' };
    const note = await actions[catalogue[event.provider].kind]?.(event);
    await WebhookEvent.updateOne({ _id: event._id }, { $set: { status: note ? 'done' : 'ignored', note: note || 'Nothing to do for this kind of message', handledAt: new Date() } });
    return { result: note || 'Nothing to do' };
  },
});

module.exports = { receive, onEvent };
