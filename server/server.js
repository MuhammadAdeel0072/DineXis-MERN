const express = require('express');
const http = require('http');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const path = require('path');
const connectDB = require('./config/db');
const { init, getIO } = require('./services/socketService');
const { initSubscriptionScheduler, runSubscriptionJobs } = require('./services/SubscriptionService');
const { sendEmails } = require('./services/notificationService');
const mongoose = require('mongoose');
const { errorHandler } = require('./middleware/errorHandler');
const { generalLimiter, isSignedIn } = require('./middleware/limits');
const { checkSettings, checkAccounts } = require('./config/check');
const log = require('./services/log');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '.env') });
if (process.env.NODE_ENV === 'production') log.install();

// Database connection is handled in startServer()

const app = express();
const server = http.createServer(app);

// Socket.IO and the every-minute subscription scheduler need a long-running
// process. On Vercel (serverless) they cannot run: emitEvent() is a safe
// no-op when Socket.IO is not initialized, and subscriptions are driven by
// Vercel Cron hitting /api/cron/subscriptions instead.
const IS_SERVERLESS = Boolean(process.env.VERCEL);
// A second copy that only works out the long reports, so that nobody waits for
// them to place an order. ops/web/api.conf sends it those requests. It runs no
// jobs, which the first copy already does, and changes nothing.
const REPORTS_ONLY = process.env.REPORTS_ONLY === 'yes';
if (!IS_SERVERLESS && !REPORTS_ONLY) {
  init(server);
  initSubscriptionScheduler();
  // Emails that could not be sent at once, for example while the mail server was down.
  if (process.env.NODE_ENV !== 'test') {
    setInterval(() => { if (mongoose.connection.readyState === 1) sendEmails().catch((error) => console.error('Waiting emails failed:', error.message)); }, 60 * 1000).unref();
    setInterval(() => { if (mongoose.connection.readyState === 1) require('./services/integrations/worker').housekeeping().catch((error) => console.error('Daily housekeeping failed:', error.message)); }, 10 * 60 * 1000).unref();
  }
}
app.set('trust proxy', 1);
if (REPORTS_ONLY) app.use((req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? next() : res.status(403).json({ message: 'This server only answers reports' })));

// CORS: wildcard origin must not be combined with credentials (browsers
// reject it, and it would be unsafe if they didn't). Auth is Bearer-token
// based, not cookies, so wildcard without credentials is sufficient for
// dev; set CORS_ORIGINS (comma-separated) to allow credentialed origins.
const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(corsOrigins.length
  ? { origin: corsOrigins, credentials: true }
  : { origin: '*', credentials: false }));

app.use('/api/', generalLimiter); // before anything is read from the body

// A provider signs the exact bytes it sends, so those are kept for its messages.
const keepRaw = (req, res, body) => { if (req.originalUrl.startsWith('/api/webhooks/')) req.rawBody = body; };
app.use('/api/webhooks/', express.json({ limit: '256kb', verify: keepRaw }));
// Pictures are sent inside the request, and only by people who are signed in.
const withPictures = express.json({ limit: '10mb' });
app.use(['/api/auth/profile', '/api/products', '/api/deals', '/api/categories'], (req, res, next) => (isSignedIn(req) ? withPictures(req, res, next) : next()));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
// Express leaves the body undefined when a request has none.
app.use((req, res, next) => { req.body ??= {}; next(); });

// The API sends data, never pages, so a browser may load nothing from it. The
// pages have their own rules (ops/web/security-headers.conf).
app.use(helmet({
  contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // the apps have other addresses
}));

if (process.env.NODE_ENV === 'development') app.use(morgan('dev'));

// ======================
// 📦 ROUTES
// ======================
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const chefRoutes = require('./routes/chefRoutes');
const riderRoutes = require('./routes/riderRoutes');
const cartRoutes = require('./routes/cartRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const dealRoutes = require('./routes/dealRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const reportRoutes = require('./routes/reportRoutes');
const staffRoutes = require('./routes/staffRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const auditRoutes = require('./routes/auditRoutes');
const shiftRoutes = require('./routes/shiftRoutes');
const posRoutes = require('./routes/posRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const stockRoutes = require('./routes/stockRoutes');
const supplierRoutes = require('./routes/supplierRoutes');
const purchaseRoutes = require('./routes/purchaseRoutes');
const financeRoutes = require('./routes/financeRoutes');
const tableRoutes = require('./routes/tableRoutes');
const menuRoutes = require('./routes/menuRoutes');
const zoneRoutes = require('./routes/zoneRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const branchRoutes = require('./routes/branchRoutes');
const workRoutes = require('./routes/workRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const checklistRoutes = require('./routes/checklistRoutes');
const integrationRoutes = require('./routes/integrationRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const onlineRoutes = require('./routes/onlineRoutes');
const loyaltyRoutes = require('./routes/loyaltyRoutes');
const assistantRoutes = require('./routes/assistantRoutes');

app.use('/api/auth', authRoutes);
// Alias: admin UserManagement calls GET /api/users; canonical route is
// GET /api/admin/users. Same admin-only handler either way.
const { protect: protectRoute } = require('./middleware/authMiddleware');
const { accountAdmin: accountAdminRoute } = require('./middleware/adminMiddleware');
const { getAllUsers: getAllUsersHandler } = require('./controllers/adminController');
app.get('/api/users', protectRoute, accountAdminRoute, getAllUsersHandler);
app.use('/api/cart', cartRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/deals', dealRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/chef', chefRoutes);
app.use('/api/rider', riderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/menus', menuRoutes);
app.use('/api/zones', zoneRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/work', workRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/checklists', checklistRoutes);
app.use('/api/integrations', integrationRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/online', onlineRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/assistant', assistantRoutes);

// ======================
// 🏠 ROOT ROUTE
// ======================
app.get('/', (req, res) => {
  res.send('DineXis API is running');
});

// Diagnostic Health Check (does not require a database connection)
app.get('/api/health', (req, res) => res.json({
  status: 'Server is running',
  database: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
  environment: process.env.NODE_ENV || 'development',
}));

// May this server be sent requests? 503 while the database does not answer.
app.get('/api/ready', async (req, res) => {
  const { db, readyState } = mongoose.connection;
  const ready = readyState === 1 && await Promise.race([
    db.command({ ping: 1 }).then(() => true, () => false), new Promise((r) => { setTimeout(r, 2000, false).unref(); }),
  ]);
  res.status(ready ? 200 : 503).json({ ready });
});

// Vercel Cron target for the subscription jobs (see vercel.json).
// Protected by CRON_SECRET, which Vercel sends as a Bearer token.
app.get('/api/cron/subscriptions', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    await connectDB();
    await runSubscriptionJobs();
    await sendEmails();
    await require('./services/integrations/worker').tick('scheduler', Date.now() + 15000);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Subscription cron failed:', error.message);
    return res.status(500).json({ ok: false, error: 'Subscription cron failed' });
  }
});

// The same for the integrations, where no worker can run (see docs/INTEGRATIONS.md).
app.get('/api/cron/integrations', async (req, res) => {
  try {
    if (process.env.CRON_SECRET) await connectDB();
    return await require('./controllers/integrationController').cron(req, res);
  } catch (error) {
    console.error('Integration cron failed:', error.message);
    return res.status(500).json({ ok: false, error: 'Integration cron failed' });
  }
});

// ======================
// ❌ ERROR HANDLING
// ======================
// 404 catch-all (must be after all routes)
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.originalUrl });
});

// Error handler middleware (must be last)
app.use(errorHandler);

// ======================
// 🚀 START SERVER — Dynamic Port Fallback
// ======================
const PORT = process.env.PORT || 5000;

const startServer = async (port) => {
  try {
    // Database connection (only on first attempt)
    if (port === PORT) {
      checkSettings();
      await connectDB();
      await checkAccounts();
      if (process.env.WORKER_MODE === 'inline' && !REPORTS_ONLY) require('./services/integrations/worker').start('inline');
    }

    server.listen(port, () => {
      console.log(`✅ Server running on port ${port}`);
      console.log(`✅ Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log('✅ System Protocol: All systems operational.\n');
    });

    server.once("error", (err) => {
      if (err.code === "EADDRINUSE" && process.env.NODE_ENV !== 'production') {
        console.log(`⚠️ Port ${port} busy, switching to ${Number(port) + 1}`);
        startServer(Number(port) + 1);
      } else {
        console.error('Server error:', err);
        process.exit(1);
      }
    });
  } catch (error) {
    console.error('❌ Server startup failed:', error.message);
    process.exit(1);
  }
};

// Only listen when run directly (local / Render / Railway). On Vercel the
// exported app is invoked per-request by api/index.js.
if (require.main === module) {
  startServer(PORT);
  // Hosts send this before a restart or a new version: finish the requests
  // that are running, then stop. The apps reconnect by themselves.
  process.once('SIGTERM', () => {
    setTimeout(() => process.exit(0), 10000).unref();
    if (!IS_SERVERLESS && !REPORTS_ONLY) getIO().disconnectSockets(true);
    server.close(() => mongoose.disconnect().finally(() => process.exit(0)));
    server.closeIdleConnections();
  });
}

module.exports = app;
