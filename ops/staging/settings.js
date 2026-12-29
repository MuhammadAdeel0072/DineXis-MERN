// Makes ops/staging/.env with random secrets, for staging on this computer only.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) { console.log('ops/staging/.env is already there'); process.exit(); }
const word = () => randomBytes(24).toString('hex');
fs.writeFileSync(file, `NODE_ENV=production
PORT=5000
DB_ROOT_PASSWORD=${word()}
DB_PASSWORD=${word()}
DB_BACKUP_PASSWORD=${word()}
DB_KEY=${randomBytes(96).toString('base64')}
JWT_SECRET=${word()}
INTEGRATIONS_KEY=${randomBytes(32).toString('base64')}
BACKUP_KEY=${randomBytes(32).toString('base64')}
CRON_SECRET=${word()}
MONITOR_KEY=${word()}
CORS_ORIGINS=http://localhost:8080
OWNER_TWO_STEP=optional
EMAIL_USER=staging@dinexis.test
EMAIL_PASS=not-a-real-password
SMTP_HOST=mailbox
SMTP_PORT=2525
SMTP_PLAIN=true
`, { mode: 0o600 });
console.log('Made ops/staging/.env');
