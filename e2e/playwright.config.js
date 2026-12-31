// Browser tests of the four apps on the real server and a throwaway MongoDB.
//   TEST_MONGO_URI=mongodb://127.0.0.1:27117 npm run build
//   TEST_MONGO_URI=mongodb://127.0.0.1:27117 npm test
// Set PW_CHANNEL=chrome to use the installed Google Chrome.
const { defineConfig, devices } = require('@playwright/test');

if (!process.env.TEST_MONGO_URI) throw new Error('TEST_MONGO_URI is not set (see scripts/start-test-mongo.sh)');

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: Number(process.env.PW_WORKERS) || 2,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // a test that passes only sometimes is a defect
  timeout: 180_000, // whole workflows, with a new database each; one step may take 10 seconds
  expect: { timeout: 10_000 },
  // On GitHub, each failure is also named on the page of the run.
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    channel: process.env.PW_CHANNEL || undefined,
    timezoneId: 'Asia/Karachi',
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
