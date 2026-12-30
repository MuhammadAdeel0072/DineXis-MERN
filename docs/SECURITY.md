# Security

What protects DineXis, what an owner must do, and how it was checked. Each item
under "In place" has a test; the file is named.

## Do now: revoke the leaked Clerk key

| | |
| --- | --- |
| What | One **test-mode secret key** of Clerk (`sk_test_…`, 50 characters, fingerprint `32fcaa9eda`) |
| Instance | `viable-boxer-41.clerk.accounts.dev` (from the publishable key beside it, which is public by design) |
| Where | `.refact/vecdb/vecdb_model_thenlper_gte-base_esize_768.sqlite`, an index made by a code assistant: 3 versions, committed 9 to 11 April 2026 |
| Who can read it | Anyone. The repository opens without signing in. The file is still in the newest commit of `origin/feature/hci-ui-ux-transformation`, and in the history of `main` and every branch made from it |
| What it opens | The Clerk **test** instance: its users, sessions and settings. Not the DineXis database, payments or email. DineXis stopped using Clerk on 11 April 2026 |
| Other secrets | None. All 3,705 files ever committed were searched, binary ones too (`node scripts/scan-secrets.js --history`) |

It was not tested whether the key still works, because that would mean using it.

1. Sign in at dashboard.clerk.com and open the application whose instance is
   `viable-boxer-41`.
2. Look at **Users** first. If real people are in it, note them: their names and
   email addresses may have been read.
3. Nothing uses Clerk now, so the simplest is **Settings → Delete application**.
   To keep it: **API keys → Secret keys**, add a new key, then delete the old one.
4. If the same Clerk account has a production instance, check that its keys are
   others. A test key does not open it.
5. Delete the branch `feature/hci-ui-ux-transformation` on GitHub when its work
   is no longer needed.

Revoking is what makes the key harmless. Removing it from the history needs a
rewrite of every branch and a forced push, and copies made earlier would still
exist, so it is optional and is the owner's decision.

## In place

| Protection | Test |
| --- | --- |
| Who may use each of the 317 addresses of the API, tried by every role and without signing in | `route-access.test.js`, `helpers/routeAccess.txt` |
| Records of another branch or another customer cannot be seen or changed, by id, on any address a role may use | `foreign-records.test.js` |
| Two-step sign-in for the admin app; owners must have it on a live server | `security.test.js`, `e2e/tests/security.spec.js` |
| Staff sessions end after 16 hours (`STAFF_SESSION_HOURS`), customers' after 30 days | `security.test.js` |
| New passwords: 12 characters for staff, 8 for customers, no common ones. Earlier passwords still work | `security.test.js` |
| Emailed codes are stored as a keyed hash | `security.test.js` |
| An address registered by a stranger returns to whoever reads its mailbox | `security.test.js` |
| Sign-in attempts are limited per person, per account and per address, counted in the database | `security-server.test.js` |
| People who are signed in are counted on their own, so one restaurant's devices do not block each other | `security-server.test.js` |
| A live server does not start with missing or unsafe settings | `security-server.test.js` |
| Logs hold no email, phone number, password, code or token | `security-server.test.js` |
| Scripts that seed or repair refuse any database that is not on this computer | `security-server.test.js` |
| Pages run only their own code, and cannot be shown inside another site | `e2e/tests/security.spec.js`, and every other browser test |
| CI stops on a new secret, also in binary files, and on a known serious flaw in a package | `.github/workflows/ci.yml` |

## The earlier audit, checked again

All 16 findings of the audit of 27 December 2026 were tried again on
28 December 2026.

| | Finding | Now | Proof |
| --- | --- | --- | --- |
| S1 | Registering an address first led to a staff account | Closed | `staff-access.test.js`, `auth-security.test.js` |
| S2 | Clerk key in Git | **Open until the owner revokes it** | see the top of this page |
| S3 | Inactive staff could still sign in | Closed | `staff-access.test.js` |
| S4 | Sessions of 30 days that could not be ended | Closed | `auth-security.test.js`, `security.test.js` |
| S5 | Four apps share one sign-in; no browser rules | Closed with an address for each app and the headers file. **The present Vercel site keeps the weakness** | `e2e/tests/security.spec.js` |
| S6 | Limits could be avoided | Closed | `security-server.test.js` |
| S7 | A rider could mark a transfer as paid | Closed | `payments.test.js` |
| S8 | Invented account numbers were shown to customers | Closed | `payments.test.js` |
| S9 | Seeded logins with public passwords | Closed: a live server does not start while one exists. **The present Vercel site does not run this check: look for admin@, chef@ and rider@dinexis.com in its user list** | `security-server.test.js` |
| S10 | The kitchen could deliver or cancel | Closed | `roles.test.js`, `route-access.test.js` |
| S11 | No record of who changed what | Closed | `roles.test.js`, `payments.test.js` |
| S12 | Codes stored as plain text | Closed | `security.test.js` |
| S13 | 6-character passwords, no second step | Closed for new passwords and owners | `security.test.js` |
| S14 | Deleting an account left the personal details | Closed | `customer-account.test.js` |
| S15 | Sign-in told whether an account exists | Closed for signing in and resetting | `security.test.js` |
| S16 | Reviews of other people's orders | Closed | `feedback-and-notices.test.js` |

## Rules for a live site

- **An address for each app**, such as `order.`, `manage.`, `kitchen.` and
  `rider.`. A browser keeps the sign-in of each address apart. On one address, a
  flaw in the public site could reach the sign-in of an owner.
- Send `ops/web/security-headers.conf` with every page. **The present Vercel site
  does not send it** and was left unchanged.
- Exactly one proxy in front of the API, which sets `X-Forwarded-For`. The API
  must not be reachable around it, or the limits can be avoided.
- `INTEGRATIONS_KEY` locks two-step sign-in and provider credentials. Keep a copy
  away from the database backups: without it, a restored database opens neither.
- An owner who lost both phone and recovery codes: whoever runs the server uses
  `node scripts/resetTwoStep.js their@email`, after making sure who is asking.

## Known and accepted for now

| Finding | Why it is acceptable, and what would change it |
| --- | --- |
| The sign-in token is kept in the browser's storage, not in a cookie scripts cannot read | Only our own code runs in the pages, each app has its own address, and staff sessions are short. Cookies are the next step if other sites' scripts are ever added |
| Registering tells whether an address has an account | The registration screen is not linked anywhere. Signing in and resetting do not tell |
| Riders' positions go to a public route service (`router.project-osrm.org`) | It has no guarantee of service either. Choose a provider before riders depend on it |
| The general request limit is counted in memory | It is only against overload. Attempts to sign in are counted in the database |
