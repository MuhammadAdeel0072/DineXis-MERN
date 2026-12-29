// The integration worker: one long-running process beside the API, with the same
// environment. Run exactly this where the outgoing IP address is fixed, because
// PRA only accepts addresses it knows. See docs/INTEGRATIONS.md.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
if (process.env.NODE_ENV === 'production') require('./services/log').install();
const mongoose = require('mongoose');
const connectDB = require('./config/db');

connectDB().then(() => {
  const { stop } = require('./services/integrations/worker').start('separate');
  console.log('Integration worker is running');
  const end = async () => {
    setTimeout(() => process.exit(0), 60000).unref();
    await stop();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', end);
  process.once('SIGINT', end);
}).catch((error) => { console.error('Integration worker could not start:', error.message); process.exit(1); });
