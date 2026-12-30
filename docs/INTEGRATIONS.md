# Integrations and loyalty

DineXis can work with Safepay (online payments), PRA e-IMS (tax invoices in
Punjab), Xero (accounting) and Claude (explanations in Insights). **Each one is
off until the owner switches it on** under Admin, Integrations. Without them
DineXis works as before.

## What has been checked, and what has not

The code follows the documentation of each provider. The tests use a stand-in on
the test computer that answers as those documents describe. **No real provider
has been called yet**, because that needs your accounts. Before you use one for
real, do the steps under "First use" and compare the result at the provider.

| Provider | You need | Sandbox |
| --- | --- | --- |
| Safepay | A merchant account and its three keys | Yes, with test cards |
| PRA e-IMS | POS registration, a token for each counter, a PCT code | Yes, "Generate Test POS" |
| Xero | A Xero organisation and a web app at developer.xero.com | Its Demo Company |
| Claude | An API key and credit in the Claude Console | No |

## Settings on the server

Set these on the API **and** on the worker, with the same values.

| Name | Needed for | Value |
| --- | --- | --- |
| `INTEGRATIONS_KEY` | saving any credential | `openssl rand -base64 32` |
| `INTEGRATIONS_KEY_PREVIOUS` | changing that key | the old key, until every credential was entered again |
| `PUBLIC_URL` | Safepay, Xero | address of the customer site, such as `https://dinexis.example` |
| `ADMIN_URL` | optional | address of the admin panel; `PUBLIC_URL/admin` if empty |
| `WORKER_MODE` | one server without a separate worker | `inline` |
| `CRON_SECRET` | hosts without a worker | the same as for meal plans |

Keep `INTEGRATIONS_KEY` outside the database and its backups. If it is lost,
nothing else is: enter the credentials again.

`PUBLIC_URL` must also serve `/api`, because Safepay and Xero come back to
`PUBLIC_URL/api/...`. That is so on Vercel today. If the API moves to another
address, forward `/api/webhooks/*` and `/api/integrations/return` to it.

## The worker

Orders, payments and closings never wait for a provider. What must be sent is
saved together with the order, and a worker sends it. There are three ways to
run it:

1. **A process of its own (recommended).** The same image as the API:
   `docker run --env-file <settings> <image> node worker.js`, or
   `npm run worker` in `server/`. Run it where the outgoing address is fixed:
   PRA only accepts addresses it knows.
2. **Inside the API.** Set `WORKER_MODE=inline` on one server that stays on.
3. **By a scheduler**, where nothing can stay on, such as Vercel. Call
   `GET /api/cron/integrations` with `Authorization: Bearer <CRON_SECRET>`,
   every minute if possible. The daily Vercel job does this too, but once a day
   is too slow for tax invoices and for cancelling unpaid orders.

The Integrations page warns when nothing is sending. A second worker does no
harm: each piece of work is taken once.

Failed work is tried again after longer and longer pauses. When a provider gave
**no answer**, the work stops and a person decides, because sending an invoice or
a refund twice would be worse than waiting. Where the provider can be asked what
happened, DineXis asks first.

## First use

### Safepay

1. Sandbox: enter the keys, press **Test**, then **Make a test payment** and pay
   with a Safepay test card. It must show as paid under Online payments.
2. In the Safepay dashboard, add the address shown under "Address for messages"
   and copy its shared secret back. Pay again: Messages must show it.
3. If you have tax rates, enter one for online payments in Settings.
4. Enter the live keys, test, switch on. Order something small, pay it, refund it.

Customers then see "Card or bank app" at checkout. The kitchen sees an order only
after Safepay itself confirms the payment; a message or the customer's return is
never trusted alone. An unpaid order is cancelled after 45 minutes (you can
change this). Transfers and cash stay as they were. Refunds are sent after the
settlement at 1 PM, as Safepay requires. Raast payments can only be refunded in
full.

### PRA e-IMS

1. Register each counter as a POS. Ask PRA (`eims@pra.punjab.gov.pk`) to allow
   the fixed address of your worker, above all if it is outside Pakistan.
2. Sandbox: enter the test POS and token, switch on, sell something and check
   the bill under Tax office. Sandbox receipts say TEST.
3. Four things are not answered in PRA's document: how to report wallets, the
   delivery fee, part refunds, and bills paid in two ways with different tax.
   **Bills with one of these are held until you choose.** Ask PRA or your tax
   adviser, not your developer.
4. Switch the sandbox off, then switch on the live POS. Only bills paid from then
   on are sent.

A bill has a PRA number only when PRA gave one. After "No answer", look in the
PRA portal, then press **Say what happened**.

### Xero

1. Create a web app at developer.xero.com with the redirect address
   `PUBLIC_URL/api/integrations/return`.
2. Choose Sandbox, sign in and pick the Demo Company. Choose the accounts with
   your accountant, test, and switch on.
3. Close a day. One draft journal appears for it. **Compare** shows later changes.
4. Do the same with your real organisation.

Entries are drafts unless you choose otherwise. Xero does not allow journals on
bank accounts, so use a clearing account.

### Claude

Enter the key, agree to what is sent, test, switch on. Insights then has an
**Explain** button. Only totals are sent: no names, phone numbers, addresses or
comments. Managers get no cost figures. It writes; it cannot change anything.
Each answer costs money at Anthropic, so there is a monthly limit (50 if you set
none). It uses Claude Opus 5.6, for which Anthropic keeps requests for 30 days.

## Who may do what

Only the owner changes connections, retries work, refunds and reads the
accounting. A manager may look at the rest when the owner adds "See
connections to other services" under Staff, Permissions. Every change is in the activity log, never with a
credential.

## Loyalty

The program is under Admin, Loyalty. Customers see their points under Profile and
choose a reward at checkout. Rewards cannot be used at the counter yet. A reward
comes off the food **before tax**: ask your accountant whether that is right.

Every balance is now the sum of a history. Customers with points from before need
a first line in it. This happens by itself when their points change. To do it for
everyone at once, make a backup and then, in `server/`:

```
node scripts/migrateLoyalty.js            # look only
node scripts/migrateLoyalty.js --apply    # write, then check every balance
```

It does not change a balance and can be run again. If the Loyalty page says that
balances do not match, the first command changes nothing and the second lists
the customers it found.

## Going back

Switch a connection off: work that waits is kept, and money that customers
already paid is still recorded. The earlier release can run on the same database.
It ignores the new collections, but it cannot show orders paid online correctly
and adds points without a history, so finish open online orders first.
