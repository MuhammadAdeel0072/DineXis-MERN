# Hosting DineXis

## What runs today

Everything is on Vercel: the four apps as files, and the API as one function
(`api/index.js`). `server.js` sees the `VERCEL` variable and does not start
Socket.IO or the subscription scheduler.

Without live updates the apps ask for news themselves. Nothing is lost, it only
arrives later:

| Screen | Asks every |
| --- | --- |
| Kitchen orders | 10 seconds |
| Customer order tracking | 15 seconds |
| Admin orders, counter, payments, riders | 30 seconds |
| Rider app | 45 seconds |
| Other admin pages | when opened |

The browser tests cover this mode ("Without live updates, as on Vercel today").

## Can Vercel do live updates?

Yes, but it does not suit this server. Vercel Functions
[accept WebSockets](https://vercel.com/docs/functions/websockets) on Fluid
compute (checked December 2026), with these limits:

- A connection closes when the function reaches its
  [maximum duration](https://vercel.com/docs/limits): 5 minutes on Hobby, up to
  about 13 minutes on Pro (30 in beta). A kitchen screen is open all day.
- Connections are spread over several instances. DineXis keeps its rooms
  (kitchen, riders, counter) in the memory of one process, so an order handled
  by one instance would not reach a screen connected to another without an
  added service such as Redis.
- Meal-plan orders need a job every minute, which needs a process that stays on.

## Recommended: one long-running API server

```
Browser ── files ──────────────▶ Vercel (the four apps, unchanged)
   │
   └── /api and live updates ──▶ one container (server/Dockerfile) ──▶ MongoDB
```

Any host that runs one container permanently and supports WebSockets will do.
**This is not set up. It needs a host account and probably a monthly fee, so it
waits for the owner's decision.**

1. Build `server/` with its `Dockerfile`. Run **exactly one** instance that does
   not go to sleep. Health check: `/api/health`.
2. Settings on that host (each is described in `.env.example`): `MONGO_URI`,
   `JWT_SECRET` (the same value as now, or everyone is signed out),
   `EMAIL_USER`, `EMAIL_PASS`, `NODE_ENV=production`, and `CORS_ORIGINS` with
   the address of the apps. Do not set `VERCEL`.
3. Settings on Vercel, then build again, because they are fixed at build time:
   `VITE_API_URL=https://<api address>/api` and
   `VITE_SOCKET_URL=https://<api address>`.
4. Remove `CRON_SECRET` from Vercel. The daily job there is then refused. If
   both schedulers ran, a meal-plan order could be made twice.

The API must move together with the live updates: an update is sent by the
process that handled the request.

To go back, remove the two `VITE_` settings, restore `CRON_SECRET` and rebuild.

The integrations need one more process, `node worker.js` in the same image, with
a fixed outgoing address. See [INTEGRATIONS.md](INTEGRATIONS.md).

More than one instance later needs the Socket.IO Redis adapter and a single
scheduler.

## Tests

`.github/workflows/ci.yml` runs on every pull request and on `main`: backend
tests on an empty MongoDB, lint and build of each app, and the browser tests.
It uses no secrets. Locally:

```
bash scripts/start-test-mongo.sh                       # needs Docker
export TEST_MONGO_URI=mongodb://127.0.0.1:27117
cd server && npm ci && npm test
cd ../e2e && npm ci && npx playwright install chromium && npm run build && npm test
```

The tests delete their database at the start, so they accept only an address on
this computer.
