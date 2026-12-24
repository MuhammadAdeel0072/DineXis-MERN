# DineXis — HCI Transformation Report

Local branch `feature/hci-ui-ux-transformation`. **Not pushed, not merged, not deployed.**
Note on branch state: local HEAD is `1efe751`; the working tree also contains the
deployment changes already live on remote `main @ e8bedd9`. Before pushing this
branch, commit the HCI work and rebase onto `main` so the PR diff is HCI-only.

## 1. Actors discovered
Customer, admin, chef, rider (`server/models/User.js` role enum) + guest browsing.
Detail in `docs/HCI_AUDIT.md`.

## 2. Pages redesigned / improved
Shared design system + layouts/navigation in all 4 apps; key pages per actor:
client Home/Menu/Cart/Checkout/SignIn/Orders (+Reservations payment text, 404, /settings route);
admin Dashboard/Orders/Menu/Staff/Users/Login; chef Dashboard/ActiveOrders/ReadyQueue/Login;
rider Dashboard/Orders/Profile/Login. Non-key pages inherit tokens/focus/reduced-motion
but were not individually reworked (see Remaining).

## 3–4. HCI audit + Nielsen improvements
Full table in `docs/HCI_AUDIT.md`. Headlines: loading skeletons with `role=status`,
empty vs error+retry states (failures previously looked like empty data),
duplicate-submit guards with progress labels, confirmations for destructive/
irreversible actions (admin cancel/delete, cart clear, chef ready/dispatch,
rider delivered), `aria-current` navigation, Esc-closing mobile menus,
labelled forms with linked errors, status badges never colour-alone,
empty states with next actions, fake data removed (see §8).

## 5. Accessibility (WCAG 2.2 AA target)
Gold `:focus-visible` ring, `prefers-reduced-motion`, skip-to-content links,
nav/main landmarks with labels, `aria-expanded/controls` toggles, dialog
semantics (native `<dialog>` confirm in chef/rider), form labels/`aria-describedby`,
icon-button labels, 44–52px touch targets (48px chef/rider), contrast fixes
(muted `#b8b3a7` on charcoal), visible thin scrollbars instead of hidden ones.
Not a formal WCAG audit; screen-reader testing not done.

## 6. Design system
Identical tokens in each app's `index.css` (Tailwind 4 `@theme`): charcoal/surface/
surface-2/gold/crimson/soft-white/muted + semantic success/warning/error/info,
radii, shadows, transitions; `dx-*` component classes (btn/input/label/card/badge/
empty/skeleton/alert/table-wrap/skip-link/touch). Midnight Gourmet identity preserved.

## 7. Responsive
Mobile nav with overlay/Esc/inert off-canvas sidebars, `min-w-0`/overflow guards,
responsive table wraps, screenshots at 390px and 1440px (`docs/screenshots/`).
360/768/1024 not individually screenshot-verified.

## 8. Frontend bugs fixed (verified by build/grep/screenshot)
- Fake payment numbers in Checkout (`0300 0000000`) and Reservations → real
  `/payments/config` values or honest "not configured" message.
- Prefilled staff credentials + `type="text"` password hack in admin/chef/rider
  Login → empty fields, real password inputs. **Demo logins must now be typed.**
- Broken `/settings` client link (no route) → route added; client `*` 404 page.
- Admin Users page had no nav entry; dead chevron button removed.
- Chef `/alert.mp3` missing asset → existing guarded sound service; chef/rider
  `/logo.png` favicon 404 → inline SVG favicon; home hero external Unsplash →
  local `hero.png`.
- Fabricated metrics removed: chef "~12m wait/~18m ETA", rider `completedToday*100`
  earnings → real counts.
- Dead buttons: chef OrderCard Info → order link; rider Reject (no API) removed;
  rider compact-card click-to-claim removed; rider language toggle now rendered.
- Silent fetch failures (client Home/Menu/Orders, admin key pages, chef dashboard,
  rider context) → error + retry. Socket listener cleanup no longer nukes others.
- Dashboard "Rs. NaN", menu image `onerror` string prop, duplicate toasts, etc.

## 9. Backend bugs fixed
Public category create/delete now admin-only; plaintext password/OTP logging removed;
NoSQL-injection OTP bypass closed (strict types, attempt limits); OTP login now
respects inactive/not-onboarded gates; forgot-password actually emails + no user
enumeration; order/receipt/mark-paid IDORs closed; kitchen transitions chef-only;
review moderation admin-only + public list published-only; rider arrived/delivered
assigned-rider checks; admin user list no longer leaks hashes/OTPs; CORS
wildcard+credentials fixed; deactivated users rejected in `protect`; rate limits on
login/forgot/reset/setup; `adminUpdateSubscription` ReferenceError (every admin
subscription update 500'd); Waiter/Manager/Cashier staff creation always failing;
`crypto.randomInt` OTPs; password min-length on reset/change; 500 error leakage
closed; validation across orders/cart/reservations/subscriptions/wallet/staff;
SMTP TLS verification on. Integration: ~130 frontend calls cross-checked vs
18 route groups; `GET /api/users` admin alias added for admin Users page.

## 10. Database / integration
No schema changes, no migrations, no data touched. Dead-code mismatches documented
(loyaltyService, userService favorites, orderService payment-intent/receipt,
unrouted SubscriptionManager, SignUp page, PlansPage `/checkout/:planId` link).

## 11. Security addressed
See §9. **Not fixed, needs decision:** client-trusted order prices/totals/`isPaid`
and manual-payment tick (server recompute needs pricing design for deal discounts);
wallet top-up/self-activate subscription without payment verification; Socket.IO
has no auth and broadcasts full orders (dormant on Vercel, live on long-running
hosts); OTPs stored plaintext; JWT 30-day no revocation; profile password change
without current password.

## 12–13. Testing + build results (actual numbers)
- Root `npm run build`: all 4 frontends build into `public/` ✓ (chunk-size
  warnings pre-existing).
- Lint before → after: client 79 → **53** problems (47E/6W; `motion` false
  positives fixed via config), admin 45 → **17** (9E/8W), chef 23 → **19**,
  rider 36 → **29** (chef/rider had no eslint config at all — added from client's).
- Server: `node --check` 86/87 pass (pre-existing `seedUsers.js` ESM issue).
  Boot without DB: `/api/health` 200, unknown 404 JSON, protected/category/review/
  kitchen/users/cron 401, login `{}` 400, OTP `{"$ne":null}` 400, DB route 503.
- Screenshots: `docs/screenshots/` (home/menu/signin/admin/chef/rider, 390+1440px),
  served from built `public/` with API returning 503 (failure-state rendering).
- **Not verified:** DB-backed E2E (no credentials; Vercel has 0 env vars),
  authenticated workflows, email delivery, Socket.IO, screen readers.

## 14. Remaining known issues
1. DB E2E blocked until env vars are added in Vercel (`MONGO_URI`, `JWT_SECRET`,
   `EMAIL_*`, `STRIPE_SECRET_KEY`, `CRON_SECRET`) + Atlas `0.0.0.0/0`.
2. Socket.IO real-time not available on Vercel serverless (REST only).
3. Client-trusted money + socket auth (§11) — highest-priority follow-ups.
4. Non-key pages (admin Deals/Reservations/Payments/Reports/Schedule/Subscriptions,
   client Plans/Profile/Settings, chef Alerts/Settings, rider OrderDetails) inherit
   the design system but lack individual error/empty/label passes.
5. Lint debt remains (above); bundle chunk warnings; mojibake toast strings in admin Menu.
6. Dead code to delete or commission: SignUp, SubscriptionManager, loyalty/user/
   order services, `/checkout/:planId`.

## 15. Screenshots
`docs/screenshots/`: home-desktop, home-mobile, menu-mobile, signin-mobile,
admin-login-desktop, admin-login-mobile, chef-login-mobile, rider-login-mobile.
Preview locally: `npm run build` then serve `public/` with SPA fallback
(`/admin/*`, `/chef/*`, `/rider/*`, `/*` → respective `index.html`).

## Next step
Adeel Khan approval to: (a) commit + rebase branch onto `main`, push branch and
open PR, (b) deploy a Vercel Preview, (c) add env vars so DB-backed verification
can run. Nothing pushed/merged/deployed in this work.
