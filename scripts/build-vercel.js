// Builds all four DineXis frontends into ./public for a single Vercel
// deployment: client at /, admin at /admin, chef at /chef, rider at /rider.
// The Express API is served separately by the api/index.js Vercel Function.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'public');

const apps = [
  { dir: 'client', base: '/', dest: out },
  { dir: 'admin-panel', base: '/admin/', dest: path.join(out, 'admin') },
  { dir: 'chef-panel', base: '/chef/', dest: path.join(out, 'chef') },
  { dir: 'rider-panel', base: '/rider/', dest: path.join(out, 'rider') },
];

const env = {
  ...process.env,
  // Same-origin API by default; an explicitly configured external API wins.
  VITE_API_URL: process.env.VITE_API_URL || '/api',
  VITE_API_BASE_URL: process.env.VITE_API_BASE_URL || process.env.VITE_API_URL || '/api',
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const app of apps) {
  console.log(`\n=== Building ${app.dir} (base ${app.base}) ===`);
  execSync(`npm run build -- --base=${app.base}`, {
    cwd: path.join(root, app.dir),
    env,
    stdio: 'inherit',
  });
  fs.mkdirSync(app.dest, { recursive: true });
  fs.cpSync(path.join(root, app.dir, 'dist'), app.dest, { recursive: true });
}

console.log('\nAll frontends built into public/');
