# DineXis — HCI / Usability Audit

Branch: `feature/hci-ui-ux-transformation` (local only, based on `main @ e8bedd9`).
Method: code inspection of all four frontends + Express API, Nielsen's 10 heuristics,
WCAG 2.2 AA target. DB-backed flows could not be exercised (no DB credentials;
Vercel project has 0 env vars) — findings below are from code + local builds +
rendering with API failure states.

## 1. Actors (verified from `server/models/User.js`)

`role: enum ['customer', 'admin', 'chef', 'rider']`, plus unauthenticated guest browsing.

| Actor | App | Responsibilities | Primary workflows | Pain points found |
|---|---|---|---|---|
| Guest | client `/` | Browse menu/deals, view product | Home → Menu → Product detail | Dim helper text; no clear loading/error state when API down |
| Customer | client `/` | OTP sign-in, cart, checkout, reservations, subscriptions/plans, tracking, profile | Menu → Cart → Checkout → Track; Reservation; Plans | Duplicate-submit risk, unlabelled form fields, destructive cart actions unconfirmed |
| Admin | admin-panel `/admin` | Menu/deals, orders, schedule, reservations, payments, staff, users, reports, subscriptions | Dashboard → Orders/Menu/Staff CRUD | Wide tables overflow mobile; deletes unconfirmed; sidebar mobile behaviour/a11y |
| Chef | chef-panel `/chef` | Kitchen queue, item-level prep, ready queue, alerts | Login → Active orders → Ready | Small touch targets for kitchen use; missing `/alert.mp3` asset; status colour-only risk |
| Rider | rider-panel `/rider` | Available/my orders, pickup, delivery, COD, location | Login → Orders → Order detail → Delivered | Mobile-first but targets/labels inconsistent; irreversible delivered action |

Auth: customer email OTP (JWT), staff email+password with role middleware
(`authMiddleware`, `adminMiddleware`, `chefMiddleware`, `riderMiddleware`), staff setup-account flow.

## 2. Page inventory

- **client (19 pages):** Home, Menu, ProductDetail, Cart, Checkout, OrderSuccess,
  Orders, OrderHistory, TrackOrderPage, Reservations, PlansPage, PlanEditor,
  SubscriptionManager, Profile, Settings, SignIn, SignUp, Help, AdminDashboard (legacy `/admin` route in client).
- **admin-panel (13):** Login, StaffSetup, Dashboard, MenuManagement, DealManagement,
  OrderManagement, MealSchedule, ReservationManagement, PaymentManagement,
  StaffManagement, UserManagement, ReportManagement, SubscriptionManagement.
- **chef-panel (8):** Login, StaffSetup, Dashboard, ActiveOrders, OrderDetails,
  ReadyQueue, Alerts, Settings.
- **rider-panel (6):** Login, StaffSetup, Dashboard, Orders, OrderDetails, Profile.
- **API:** 18 route groups under `/api` (auth, cart, admin, analytics, products,
  categories, deals, orders, reservations, payments, chef, rider, reviews,
  reports, staff, subscriptions, recommendations, schedule) + `/api/health` + cron.

## 3. Nielsen heuristic findings

Severity: 4=critical, 3=major, 2=minor, 1=cosmetic. "Fix" = implemented on this branch
(details + evidence in `HCI_TRANSFORMATION_REPORT.md`).

| # | Heuristic | Actor / page | Finding | Sev | Fix |
|---|---|---|---|---|---|
| 1 | Visibility of status | All list/dashboard pages | Fetching shown as blank/ambiguous; API failure indistinguishable from empty data | 3 | Skeleton/loading with `role=status`, distinct empty vs error+retry states on key pages |
| 2 | Visibility | Forms (checkout, login, CRUD) | Submit buttons stay enabled → duplicate submissions, no progress label | 3 | Disable + progress label while submitting on key forms |
| 3 | Match real world | Chef/rider | Technical/ambiguous labels, status by colour alone | 2 | Plain labels; status badges always carry text |
| 4 | User control | Admin deletes, cart clear, rider delivered | Destructive/irreversible actions without confirmation | 3 | Confirmation before delete/clear/delivered where missing |
| 5 | User control | Mobile nav (all) | Menu toggle without aria state; no Esc close | 2 | `aria-expanded`/`aria-controls`, Esc closes, overlay |
| 6 | Consistency | All 4 apps | Each app defined its own colours/components; inconsistent buttons/inputs/badges | 3 | Shared design tokens + `dx-*` component classes in every `index.css` |
| 7 | Error prevention | SignIn/Checkout/Login forms | Inputs without associated labels; errors not linked to fields | 3 | `htmlFor`/`id`, `aria-describedby`, preserved input on error |
| 8 | Recognition | Navigation | Active page not programmatically indicated | 2 | `aria-current="page"` + visual active state |
| 9 | Flexibility/efficiency | Chef/rider | Touch targets below 44px for kitchen/mobile use | 3 | Minimum 44px targets in nav/primary actions |
| 10 | Aesthetic/minimalist | Dashboards | Dense cards, dim low-contrast helper text on charcoal | 2 | Muted token `#b8b3a7` (AA on #121212), targeted contrast fixes |
| 11 | Error recovery | All | Generic failure, no retry path | 3 | Error state with retry on key data pages |
| 12 | Help/docs | Empty states | Empty lists give no next step | 2 | Empty states with guidance/action |
| 13 | Accessibility (WCAG) | All | No visible focus ring standard, no reduced-motion support, no skip link, landmarks inconsistent | 3 | `:focus-visible` gold ring, `prefers-reduced-motion`, skip-to-content, nav/main landmarks |
| 14 | Responsive | Admin tables | Wide tables cause horizontal page overflow on mobile | 3 | `dx-table-wrap` overflow-x containers |
| 15 | Bug | Chef alerts | `/alert.mp3` referenced but asset missing (404, silent failure) | 2 | Graceful sound handling, no missing-asset request |
| 16 | Bug | Client SignIn | `process.env` in browser code (fixed in deployment work) | 3 | `import.meta.env.DEV` |

## 4. Design system (shared tokens, all 4 apps)

Identity preserved: "Midnight Gourmet" charcoal `#121212`, gold `#D4AF37`,
crimson `#dc143c`, Outfit + Playfair Display. Added semantic tokens
(success `#34d399`, warning `#fbbf24`, error `#f87171`, info `#60a5fa`,
muted `#b8b3a7`, surfaces `#1a1a1a`/`#222222`), radii/shadow/transition tokens,
and `dx-*` component classes (button/input/label/card/badge/empty/skeleton/
alert/table-wrap) defined identically in each app's `index.css` (Tailwind 4 `@theme`).

## 5. Known limits of this audit

- No DB credentials → authenticated CRUD/E2E workflows not exercised live.
- Socket.IO real-time does not run on Vercel serverless (REST fallback only).
- Lint debt pre-exists (counts in transformation report); not all cleared.

## 6. Round 2 coverage update (2026-12-25)
All 46 pages (client 19, admin 13, chef 8, rider 6) have now had an individual pass; no page is left on the old styling. Nielsen findings from §3 were re-checked per page: status visibility (skeletons/badges), real-world language (plain restaurant terms, fake "live/SSL/protocol" claims removed), user control (back/cancel/confirmations), consistency (dx-* everywhere), error prevention (inline validation, duplicate-submit guards), recognition (labels/help/empty guidance), efficiency (one-tap routine rider steps, confirmations only for irreversible/money actions), minimalism (fake stats/cards removed), error recovery (error+retry, preserved input), help (contextual guidance, Help page links). Remaining limits: DB-backed flows unverified without env vars; payment verification needs an owner decision (see report).
