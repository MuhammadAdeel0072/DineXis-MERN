# Backups and recovery

Goal: at most **5 minutes** of data lost, back at work within **1 hour**.

## How it works

`ops/backup/backup.js` runs all the time beside the database.

| | |
| --- | --- |
| Full copy | Once a day, with `mongodump --oplog` |
| Changes since then | Every minute, from the database's own log of changes (the oplog) |
| Locked | Each file with AES-256-GCM and `BACKUP_KEY`. A changed, cut or renamed file is refused |
| Second place | Each file is copied to `BACKUP_COPY_DIR`, read back and compared |
| Kept | 14 days (`BACKUP_KEEP_DAYS`), and always the two newest full copies |
| Watched | The monitor alerts when a backup fails or is 4 minutes old |

The database must be a replica set (one member is enough) and the user needs only
the role `backup`. If the oplog no longer reaches back to the last slice, for
example after a long stop, a new full copy is taken by itself.

**Hosted databases:** on MongoDB Atlas this needs a plan whose oplog can be read.
That was not tried here, because it needs an account. On a plan without it, only
the daily copy works, which misses the 5-minute goal. Decide this with the
hosting (stage 9E).

## Three things in three places

1. The backups, on a disk of **another** computer than the database.
2. The second copy, with **another provider**.
3. The secrets: `BACKUP_KEY`, `INTEGRATIONS_KEY`, `JWT_SECRET` and the database
   passwords. In a password manager **and** on paper in the owner's safe. Never
   beside the backups. Without `BACKUP_KEY` no backup can be opened. Without
   `INTEGRATIONS_KEY` the restored system runs, but provider credentials and
   two-step sign-in must be set up again.

## Restore, step by step

Do it calmly: the restore never overwrites. It refuses a database that is not
empty. The counter bills on paper meanwhile (docs/PAPER_BILLING.md).

1. **Stop everything that uses the database**, so that nothing is written to
   two places.
   ```
   docker compose stop web api worker reports
   ```
2. Keep the damaged database as it is. Start an **empty** one beside it, a
   replica set, and make the app's user again (see `ops/staging/db-check.sh`).
3. Restore. `--from` is the second place, when the first one is lost. `--at`
   goes back to just before a mistake.
   ```
   BACKUP_KEY=… node ops/backup/restore.js "mongodb://root:…@new-db:27017/?authSource=admin&replicaSet=rs0" \
     --from /second-place --at 2026-12-28T18:30:00Z
   ```
   It says up to which time the data goes. Write that time down.
4. Compare with the old database, if it can still be read, or with the last
   closing and the printed receipts:
   ```
   mongosh "<address>" --quiet --file ops/backup/totals.js
   ```
5. Point `MONGO_URI` at the new database. Start the worker **after** the API:
   ```
   docker compose up -d api && docker compose up -d worker reports web
   ```
6. Sign in as the owner. Look at the last orders, the open cash shifts, the
   closing page and Integrations. Bills to PRA and online payments made in the
   missing minutes are not in the restored data: look them up with the provider
   and **do not send them again** before that.
7. Enter what is missing from paper and receipts (docs/PAPER_BILLING.md).
8. Start the backups on the new database into a **new** folder.

Practise this every three months, and after every change of the hosting.

## What the drill of 29 December 2026 showed

On the staging copy of the system, on one laptop, with made-up data: 200,544
orders, 192,227 payments, 20,024 customers. Compared were 12 money totals, and
for all 59 collections the number of records, the indexes and a checksum of the
content.

| Restore | Compared with | Result | Time |
| --- | --- | --- | --- |
| 1. Newest state, from the first place | the source at that moment | 12 of 12, 59 of 59, 59 of 59, 59 of 59 the same | 6 min 1 s for the data; **7 min 40 s** from nothing to an API where the owner signs in |
| 2. Back to a chosen minute, only from the second place, after more orders came in | the source at that minute | all the same; the later orders are not in it | 12 min 53 s, while browser tests used the same laptop |
| 3. Database killed in the middle of writing | the last record in the backup | **34 seconds** lost | 7 min 26 s |

Restore 3 was compared by the time of the last saved record, not by checksums.
A restore into a database that was not empty was refused.

Three faults in the restore were found by practising, and are fixed:

1. The last file of changes could not be opened when it held no changes.
2. Changes made **while** the full copy ran could be missing.
3. The changes inside the full copy could not be replayed together with left-out
   collections.

`server/tests/backup-files.test.js` checks the choice and opening of the files.

Not shown by this drill: a slower or smaller server, a second place at a real
other provider (here it was another folder), and a hosted database. A computer
that sleeps or is off makes no backups in that time.
