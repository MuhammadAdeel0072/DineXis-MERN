// Watches DineXis from outside the API and tells the owner when something is
// wrong. A process of its own, best on another computer than the API: it must
// still work when the API and the database do not. See docs/MONITORING.md.
//
//   MONITOR_API      address of the API, such as http://api:5000
//   MONITOR_KEY      the same secret as the API has
//   MONITOR_BACKUP   status page of the backups, such as http://backup:9100
//   MONITOR_DISKS    folders on the disks to watch: name=/path,name=/path
//   MONITOR_SECONDS  between looks (30)
//   ALERT_EMAIL      who gets the alerts, comma-separated
//   ALERT_URL        also posts { text } there (chat or phone alert service)
//   HEARTBEAT_URL    called after each look, so an outside service notices when
//                    this program itself has stopped
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') require('./services/log').install();
const fs = require('node:fs');
const { problemsIn, createWatch } = require('./services/watch');

const env = process.env;
const list = (text) => (text || '').split(',').map((part) => part.trim()).filter(Boolean);
const SECONDS = Number(env.MONITOR_SECONDS) || 30;
const NAME = env.MONITOR_NAME || 'DineXis';
const people = list(env.ALERT_EMAIL);
const disks = list(env.MONITOR_DISKS).map((part) => { const [name, folder] = part.split('='); return { name, folder }; });

const get = async (url, headers) => {
  try { const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) }); return res.ok ? await res.json().catch(() => ({})) : null; } catch { return null; }
};
const look = async () => {
  const [api, ready, figures, backup] = await Promise.all([
    get(`${env.MONITOR_API}/api/health`), get(`${env.MONITOR_API}/api/ready`),
    get(`${env.MONITOR_API}/api/monitor`, { authorization: `Bearer ${env.MONITOR_KEY}` }),
    env.MONITOR_BACKUP ? get(env.MONITOR_BACKUP) : undefined,
  ]);
  return {
    api, ready, figures, backup,
    disks: disks.map(({ name, folder }) => { try { const { blocks, bavail } = fs.statfsSync(folder); return { name, used: 1 - bavail / blocks }; } catch { return { name, used: null }; } }),
  };
};

const TITLE = { new: 'Problem', still: 'Still a problem', over: 'Solved' };
const send = async (message) => {
  const title = `${NAME}: ${TITLE[message.kind]}`;
  const text = `${message.text}\n\nSince ${message.since.toISOString()}. What to do: docs/MONITORING.md, "${message.key}".`;
  const ways = [];
  if (people.length) ways.push(require('./services/emailService').sendPlain(people, title, text));
  if (env.ALERT_URL) {
    ways.push(fetch(env.ALERT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `${title}\n${text}`, key: message.key, kind: message.kind }), signal: AbortSignal.timeout(8000) })
      .then((res) => { if (!res.ok) throw new Error(`the alert address answered ${res.status}`); }));
  }
  const results = await Promise.allSettled(ways);
  for (const { reason } of results.filter((r) => r.status === 'rejected')) console.error('An alert could not be sent one way:', reason.message);
  return results.some((r) => r.status === 'fulfilled'); // one way is enough
};

const main = async () => {
  if (!env.MONITOR_API || !env.MONITOR_KEY) throw new Error('MONITOR_API and MONITOR_KEY must be set');
  if (!people.length && !env.ALERT_URL) throw new Error('Set ALERT_EMAIL or ALERT_URL: alerts must reach someone');
  const watch = createWatch();
  let ended = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { ended = true; setTimeout(() => process.exit(0), 100); });
  console.log(`Watching ${env.MONITOR_API} every ${SECONDS} s`);
  while (!ended) {
    for (const message of watch.next(problemsIn(await look()))) {
      console[message.kind === 'over' ? 'log' : 'error'](`${TITLE[message.kind]} (${message.key}): ${message.text}`);
      if (await send(message)) watch.told(message);
    }
    if (env.HEARTBEAT_URL) await get(env.HEARTBEAT_URL);
    await new Promise((resolve) => { setTimeout(resolve, SECONDS * 1000); });
  }
};
main().catch((error) => { console.error('The monitor stopped:', error.message); process.exit(1); });
