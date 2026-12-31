// Vercel Function entry point: serves the existing Express API.
// All /api/* requests are rewritten here (see vercel.json); the Express
// app keeps its original /api/... route paths.
process.env.VERCEL = process.env.VERCEL || '1';

const connectDB = require('../server/config/db');
const app = require('../server/server');

module.exports = async (req, res) => {
  // Health and cron do their own handling; everything else needs MongoDB.
  const path = (req.url || '').split('?')[0];
  if (path === '/api/health') {
    // A new instance has not connected yet. Health tells whether it can, but
    // always answers soon. The reason of a failure stays in the log.
    let timer;
    await Promise.race([
      connectDB().catch(() => {}),
      new Promise((resolve) => { timer = setTimeout(resolve, 5000); }),
    ]);
    clearTimeout(timer);
  }
  if (path !== '/api/health' && path !== '/api/cron/subscriptions') {
    try {
      await connectDB();
    } catch (error) {
      console.error('Database connection failed:', error.message);
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        error: 'Database unavailable',
        message: 'The database connection could not be established. Check MONGO_URI and MongoDB Atlas network access.',
      }));
    }
  }
  return app(req, res);
};
