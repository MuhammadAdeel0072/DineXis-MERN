# Watching DineXis

`server/monitor.js` looks every 30 seconds and tells the owner by email
(`ALERT_EMAIL`) and at a web address (`ALERT_URL`), such as a phone alert
service. A problem is told when it was seen twice in a row, again after four
hours, and once more when it is over.

Run it on **another computer** than the API. And because it can stop too, let an
outside service watch it: set `HEARTBEAT_URL` to an address that service expects
to be called, and let the same service open `/api/health` every minute.

| Alert | It means | What to do |
| --- | --- | --- |
| `api` | The API does not answer | Paper bills after 5 minutes. Look whether its computer and process run; read its last log lines; start it again |
| `database` | The API runs, the database does not answer | The same. Look at the database's disk first. Start it again; if its data is damaged, docs/BACKUP.md |
| `worker` | No sign of the worker for 5 minutes | Start it again. Bills and payments wait and are sent afterwards |
| `backup` | A backup failed, or none for 4 minutes | Read the reason in the alert: full disk, wrong password, database away |
| `secondCopy` | The second place gets no files | Its storage is full or cannot be reached. The first place still works |
| `payments` | A paid order does not match its payments | Do not close the day. Open the order named in the alert and its payments, compare with the drawer or the bank |
| `bills` | A bill has waited 30 minutes for PRA | Integrations → bills shows the reason |
| `jobs` | Work for an outside service was given up | Integrations → problems. Each one says why and can be tried again |
| `emails` | Emails have waited 15 minutes | The mail account's password or daily limit |
| `errors` | More than 1 in 100 requests failed inside the server | Search the logs for `"level":"error"` |
| `disk-…` | A disk is 85% full | Make room or a larger disk **today**: a full disk stops the database |
| `figures` | The API gives no figures | `MONITOR_KEY` differs between the API and the monitor |

## Is it running, and is it ready?

- `/api/health`: the process runs. Used to decide on a restart.
- `/api/ready`: it may be sent requests. 503 while the database does not answer.
- `/api/monitor`: the figures for the monitor. Needs `MONITOR_KEY`; without it
  in the settings, the address does not exist.

## Logs

One line of JSON for each message: time, level, message, and the request it
belongs to (`request`). The same number is in the answer's header
`x-request-id`, so a failure someone reports can be found. Emails, phone
numbers, codes, tokens and database addresses are taken out. Every failure
inside the server is one line with `"level":"error"`; that is the error report.
Keep logs 30 days.
