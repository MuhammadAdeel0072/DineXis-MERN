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

---

## Round 2 — 100% page coverage (2026-12-25, same branch, local only)

### Coverage
- Pages discovered: **46** (client 19, admin 13, chef 8, rider 6)
- Pages individually redesigned/improved: **46 / 46** (round 1: 21; round 2 full pass on the remaining 25 + consistency pass on round-1 pages + all shared components incl. modals, NotificationTray, ui/Button+Input in every panel, rider maps)
- Pages not redesigned: **none**. Dead code improved but still unrouted (owner decision to route or remove): client `SignUp`, `SubscriptionManager`, `AuthModal`, `ProductDetailModal`.
- Admin `SubscriptionManagement` was unreachable (no route/nav) — now routed at `/subscriptions` with "Meal Plans" nav.

### Round-2 bugs fixed (evidence in commit history / code)
- Client: PlansPage crash (missing import) + dead `/checkout/:id` link; ProductDetailModal undefined `deals` crash; SubscriptionManager nonexistent API endpoints/payload; OrderDetailModal status-map/address mismatch; AdminDashboard hardcoded fake "Total Users: 2"; Profile/Settings blank-name + wallet-reset bugs; dead address/notification/delete buttons wired or made honest; TrackOrderPage crash + fake "Live Signal"; OrderSuccess `Rs. undefined`; PlanEditor wrong address field + fake SSL claim; 15s idle pop-up removed; ETA/stepper/auth-modal fixes.
- Admin: MealSchedule hardcoded "Active" for every subscriber; StaffSetup wrong "sent to your phone" copy (server emails code); ReportManagement swallowed errors; subscription table colSpan/keyboard/stale-modal/NaN; NotificationTray corrupt-localStorage crash; payment/deal guards.
- Chef/Rider: rider OrderDetails missing-import crash, endless spinner, local-only fake COD collection (now real API), dead navigation wired, fake distance/area/earnings removed, i18n literal keys, chef Settings corrupt-JSON crash + unlabelled 24px toggles, chef OrderDetails lowercase status mismatch + hidden special instructions, Leaflet attribution restored + tile-failure fallback, fake "live sync" claims removed.
- Backend: **server-side price recomputation** (`server/services/pricingService.js`) — client prices/totals/`isPaid` ignored, orders start unpaid, `PUT /orders/:id/pay` admin-only; subscription/reservation money fields likewise server-derived. **Wallet top-up / plan self-activate guarded** (403 unless explicit demo env opt-in) — free-money closed. **Socket.IO authenticated** (JWT handshake, role rooms, no full-order broadcasts to guests, rider-location/admin-action authorized) + all 4 clients now send the token and staff panels reconnect after login/logout. Admin order-status alias mapping + frontend enum alignment; terminal-order resurrection blocked; atomic rider claim; password-change requires current password; operator-injection and validation hardening.

### Round-2 QA (actual)
- Root `npm run build`: all 4 frontends pass.
- Lint: client 53→10, admin 17→10, chef 19→13, rider 29→14 (remaining mostly pre-existing fast-refresh/exhaustive-deps).
- Server `node --check`: 87/88 (pre-existing `seedUsers.js` ESM). Boot: `/api/health` 200; DB routes clean 503 without `MONGO_URI`. Pricing + Socket.IO unit/live-stub tests passed in backend workstream (tampered totals overridden; guest/customer do not receive staff order events, chef does).
- Screenshots: `docs/screenshots/` (390px + 1440px). Authenticated pages render login/empty/error states — no DB credentials exist, so DB-backed E2E remains unverified. This is stated, not hidden.

### Remaining decisions for owner
1. Payment flow: gateway (Stripe keys + checkout + webhook + currency) vs manual transfer + admin approval queue. Until then wallet top-up / plan pay-now return an explanatory 403 (demo opt-in env vars documented in code).
2. `selectedOptions` pricing: variation groups are not persisted server-side, so options are display-only in totals.
3. Route or remove dead client code (SignUp/SubscriptionManager/AuthModal/ProductDetailModal).
4. Vercel env vars still required for DB-backed verification; Socket.IO real-time needs a long-running host (REST fallback on Vercel).
5. Lint debt, chunk-size warnings, OTP plaintext storage, JWT lifetime/revocation — documented, not silently changed.

---

## Mobile Responsiveness Pass (2026-12-25, same branch, local only)

### Method (evidence-based)
- Built all 4 frontends, served `public/` locally with SPA fallback, rendered with headless Chromium (Playwright) at **360 / 390 / 768px**, spot-checked **1024 / 1440px**.
- Two render modes: (a) unauthenticated/API-down — 141 route-widths; (b) authenticated + data-filled via mocked API responses and seeded auth — 129 route-widths. Mock data is test-only (never shipped); it exists so tables/cards/modals render with realistic long names, emails, addresses and order IDs.
- Programmatic checks per route-width: page-level horizontal overflow (`scrollWidth > clientWidth`), elements extending past the viewport (excluding closed off-canvas sidebars, decorative blurs, Leaflet tiles, and content inside intentional horizontal-scroll containers), touch targets <40px, inputs <16px (iOS focus zoom), page errors.
- **Render-verified:** all client routes and all admin/chef/rider routes in mocked-auth mode (43 routes × 3 widths) plus unauthenticated states. **Source-audited additionally:** every page/component file (88 files changed) for fixed widths, unwrapped tables, modal sizing, grids, long-string wrapping. Real DB-backed rendering remains unverified (no credentials/env vars) — stated, not hidden.

### Measurements before → after (mocked-auth, 360/390/768)
- Page-level horizontal overflow: **4 route-widths → 0** (admin Menu/Deals at 360/390; root cause included an ErrorBoundary `<pre>` at fixed 672px — now viewport-capped).
- Inputs <16px (iOS zoom): **44 inputs across 14 route-widths → 0 at ≤768px** (16px enforced ≤1023px in every app's design system; remaining 12–14px selects are desktop-only ≥1024px).
- Small touch targets: menu category/add buttons 37–39px → ≥44px; remaining measured items are skip links (screen-reader only), hidden file inputs, Leaflet attribution links, and one inline text link (WCAG inline exception).
- Page errors: 0 before and after. Desktop spot-check 1024/1440: 0 page overflow.

### What was fixed, per app
- **Design system (all 4 `index.css` + `index.html`):** `viewport-fit=cover`, safe-area insets, 16px/44px form controls on mobile+tablet, modal backdrop/panel utilities (`max-w-[calc(100vw-2rem)]`, `max-h-[100dvh]` scrollable, overscroll-contained), table-wrap in-card scrolling, anywhere-wrap for emails/IDs/addresses, container gutters, `overflow-x: clip` root-cause guard, coarse-pointer ≥44px buttons, tiny 8/9px text raised.
- **Client (33 files):** navbar fits 360px + drawer capped/scrollable; all modals dvh-sized with sticky actions; hero H1/CTAs stack; menu search/chips/cards; cart scaled + fixed bottom checkout bar with safe-area (content padded, never hidden); checkout stepper/payment/address fit + sticky step actions; OTP boxes fluid (were 328px in a 264px box); PlanEditor dish rows/menu modal; sticky add-to-cart on ProductDetail; tables scroll inside cards.
- **Admin (22 files):** every management table wrapped for in-card horizontal scroll (never page scroll); sidebar off-canvas capped at `100vw-3rem` with overlay; KPI grids stack; charts responsive; header/filter/search/pagination wrap; modals dvh + sticky actions; long emails/IDs wrap.
- **Chef (17 files):** layout/sidebar mobile behavior, NotificationTray reachable on mobile, order cards stack with 48px queue actions, confirm dialogs dvh-sized, settings switches, forms 16px.
- **Rider (16 files):** layout + bottom navigation with safe-area, delivery cards stack, sticky delivery/COD actions, maps resize with attribution + tile-failure fallback, order details/address/phone wrap, profile/forms fit 360px.

### QA
- Root `npm run build`: all 4 frontends pass. Lint unchanged from round 2: client 10, admin 10, chef 13, rider 14.
- Screenshots: `docs/screenshots/mobile/` — 86 captures (every mocked-auth route at 390px + 768px). Authenticated screens show mocked data, labelled as such here; login screens are real renders.
- Remaining limitations: no real-device/iOS Safari test; DB-backed data shapes may differ from mocks; Leaflet attribution links remain small (third-party); desktop ≥1024px keeps compact 12–14px selects by design.

---

## Dark/Light Theme (2026-12-25, same branch, local only)

### System
- `data-theme="dark"|"light"` on `<html>` in all four apps. Default: saved choice → `prefers-color-scheme` → dark (brand default). Persisted in `localStorage` under the shared key `dinexis-theme`; in production the four apps are same-origin paths, so the choice carries across customer/admin/chef/rider, and a `storage` listener syncs open tabs.
- No flash of wrong theme: an inline script in each `index.html` sets `data-theme` + `color-scheme` before first paint.
- Toggle: sun/moon icon button (`ThemeToggle` component per app), 44px target, `aria-label` + `aria-pressed`, visible focus. Locations: customer navbar (mobile + desktop, incl. sign-in), admin header + login + staff-setup, chef mobile top bar + desktop header + login + staff-setup, rider header + login + staff-setup.

### Token approach / hardcoded colours
- Light theme remaps the design tokens (charcoal→warm paper `#faf6ec`, surface→white, soft-white→ink `#2b2110`, muted→`#5a5040`, gold→`#7c5e10`, semantic colours darkened for AA) **and** the Tailwind `--color-white`/`--color-black` variables. In Tailwind 4 every white/black utility (`text-white`, `bg-white/5`, `border-white/10`, `bg-black/20`, gradients…) resolves through those variables, so ~900 hardcoded dark-surface utilities across all 46 pages theme at once without per-page edits.
- Targeted exceptions: white text stays white on solid crimson/error/success/red/green/orange surfaces; arbitrary dark hex surfaces (`bg-[#1a1a1a]` etc.) → white/paper; raw `rgba(255,255,255,…)` component styles (`.glass`, `.card-premium`, `.dx-card/input/badge/empty`, admin sticky table column) → ink-based; `[color-scheme:dark]` fields → light; select options, Leaflet container/popups themed. Toasts (all apps + socket toasts), admin chart tooltips/legend and rider toast now use CSS variables instead of fixed dark hex. The original home hero image is unchanged (slightly stronger opacity in light mode so it does not wash out).

### QA (evidence)
- All 4 frontends build; lint unchanged (client 10, admin 10, chef 13, rider 14).
- Render-verified headless Chromium serving the combined `public/` build with mocked API/auth (test-only): 8 screens (client home/menu, admin login/dashboard, chef login/dashboard, rider login/dashboard) × dark/light × 390/1440px = **32 screenshots** in `docs/screenshots/theme/`. Programmatic checks: correct `data-theme` on every screen, toggle present on every screen, **0 horizontal overflow** introduced, toggle switches theme, persists to localStorage and survives reload; `prefers-color-scheme` default verified (headless light default applied before any saved choice).
- Contrast (WCAG AA, computed): light body 14.66:1, muted 7.33:1, gold-on-white 6.06:1, paper-on-gold button 5.61:1, success 5.48:1, error 6.47:1, white-on-crimson 6.93:1; dark body 14.19:1, muted 8.96:1, gold-on-surface 8.28:1. All ≥ 4.5:1.
- Limitations: authenticated screens use mocked data; hero/product images could not load in the offline QA browser (alt text visible in captures — image URLs unchanged); map tiles themselves are third-party and stay as-is; no real-device test yet. Nothing pushed/merged/deployed.
