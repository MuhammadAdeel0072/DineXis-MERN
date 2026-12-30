# Running and testing the live setup

Everything here runs **on this computer only**, with made-up settings and people.
Nothing is deployed from here.

| Folder | What it is |
| --- | --- |
| `staging/` | The whole system as it would run live, in Docker |
| `web/` | The web server's rules: which address goes to which service, security headers |
| `backup/` | Backup every minute, and restore. See `docs/BACKUP.md` |
| `load/` | Made-up trading of two years, and a busy evening |

## Start and stop

```
node ops/staging/settings.js                               # once: random secrets in ops/staging/.env
docker compose -f ops/staging/compose.yml up -d --build
docker compose -f ops/staging/compose.yml stop             # keeps the data
```

`ops/staging/.env` stays out of Git. Reachable from this computer only:

| Address | What |
| --- | --- |
| http://127.0.0.1:5500 | The API, through the web server |
| http://127.0.0.1:8025 | Test mailbox: every email and alert; nothing is delivered |
| 127.0.0.1:27317 | The staging database |

## The services

| Service | Does | Memory limit |
| --- | --- | --- |
| `web` | Takes every request and sends it to `api` or `reports` | 64 MB |
| `api` | Orders, payments, everything a screen asks for | 768 MB |
| `reports` | The same program for the long reports only, so that they never hold up an order | 768 MB |
| `worker` | Timed work. Run exactly one | 384 MB |
| `db` | MongoDB, as a replica set of one | 2 GB |
| `backup` | A full copy each day, changes each minute, in two places | 512 MB |
| `monitor` | Checks and alerts. Live, on another computer. See `docs/MONITORING.md` | 128 MB |
| `mailbox` | Staging only | none |

Together about 4.6 GB at most, without `mailbox`.

## Measuring

```
MONGO_URI=mongodb://127.0.0.1:27317/dinexis_load node ops/load/seed.js   # two years of orders
node ops/load/routes.js                                                  # the slowest lists and figures
node ops/load/run.js 30 10 200 busy-evening                              # minutes, orders a minute, customers, name
node ops/load/run.js 5 30 600 peak
```

`seed.js` refuses a database that is not on this computer or not empty. Results
go to `ops/load/results/`. Measure with the laptop plugged in and nothing else
running: on battery the processor slows down and the numbers mean little.
