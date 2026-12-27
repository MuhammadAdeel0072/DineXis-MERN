// Builds the four apps with the real deployment script, twice: once with live
// updates and once without them, as on Vercel today.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
for (const [site, socketUrl] of [['live', '/'], ['polling', '']]) {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-vercel.js')], {
    stdio: 'inherit',
    env: { ...process.env, VITE_API_URL: '/api', VITE_API_BASE_URL: '/api', VITE_SOCKET_URL: socketUrl },
  });
  const out = path.join(__dirname, '.sites', site);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'public'), out, { recursive: true });
}
