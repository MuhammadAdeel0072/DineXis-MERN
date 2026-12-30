// How many requests came in the last five minutes, and how many failed inside
// the server. In memory: it is about this process now.
const WINDOW = 5;
const minutes = new Map(); // minute -> { requests, failed }
let last = null;

const slot = () => {
  const now = Math.floor(Date.now() / 60000);
  if (!minutes.has(now)) { minutes.set(now, { requests: 0, failed: 0 }); for (const key of minutes.keys()) if (key <= now - WINDOW) minutes.delete(key); }
  return minutes.get(now);
};
const recent = () => {
  slot();
  const sum = [...minutes.values()].reduce((all, m) => ({ requests: all.requests + m.requests, failed: all.failed + m.failed }), { requests: 0, failed: 0 });
  return { ...sum, last: sum.failed ? last : null };
};
/** A failure outside any request, such as in work done afterwards. */
const failedElsewhere = (what) => { slot().failed += 1; last = what; };

const countRequests = (req, res, next) => {
  slot().requests += 1;
  // 503 is the answer of /api/ready while the database is away: not a fault here.
  res.once('finish', () => { if (res.statusCode >= 500 && res.statusCode !== 503) { slot().failed += 1; last = `${req.method} ${req.baseUrl}${req.route?.path || ''}`; } });
  next();
};

module.exports = { countRequests, failedElsewhere, recent };
