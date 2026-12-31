import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { Ban, Bell, Boxes, ChefHat, CircleCheck, Ellipsis, RotateCcw, Utensils } from "lucide-react";
import Logo from "./Logo";
import ThemeButton from "./ThemeButton";
import { Notice, Sheet } from "./ui";
import { useAlertContext } from "../hooks/useAlertContext";
import { useNow } from "../hooks/useNow";
import { useOrderContext } from "../hooks/useOrderContext";
import { clock, isCooking, isDone, isLate, isNew } from "../utils/orderText";

const shortClock = (now) => clock(now).replace(/\s?[ap]\.?m\.?$/i, '');

const BellLink = () => {
  const unread = useAlertContext().alerts.filter((alert) => !alert.read).length;
  return (
    <NavLink to="/alerts" aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'} className="dx-round aria-[current=page]:bg-ink aria-[current=page]:text-page">
      <Bell className="w-5 h-5" aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true" className="absolute top-2 right-2.5 w-2.5 h-2.5 rounded-full bg-brand" />}
    </NavLink>
  );
};

/** The top of the wall display: no buttons to press, only what matters from afar. */
const WallBar = ({ now, orders }) => (
  <header className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 min-h-[92px] px-4 py-3 md:px-8 bg-bar border-b border-line">
    <Link to="/orders" aria-label="Leave the wall display" className="rounded-xl"><Logo className="text-[1.75rem]" /></Link>
    <p className="flex gap-5 md:gap-7 dx-name whitespace-nowrap max-md:order-last">
      <span>{orders.filter(isCooking).length} cooking</span>
      <span className="text-danger">{orders.filter((order) => isLate(order, now)).length} late</span>
      <span className="text-ok">{orders.filter(isDone).length} ready</span>
    </p>
    <time className="dx-huge">{clock(now)}</time>
  </header>
);

const ChefLayout = () => {
  const { orders, offlineSince, refreshOrders } = useOrderContext();
  const [more, setMore] = useState(false);
  const now = useNow(1000);
  const { pathname } = useLocation();
  const wall = useSearchParams()[0].get('view') === 'wall' && pathname === '/orders';
  const waiting = orders.filter((order) => isNew(order) || isCooking(order)).length;
  const ready = orders.filter(isDone).length;
  const count = (n) => (n > 0 ? ` ${n}` : '');
  const pages = [
    ['/', 'Overview'], ['/orders', `Queue${count(waiting)}`], ['/ready', `Ready${count(ready)}`], ['/availability', 'Sold out'],
    ['/stock', 'Stock'], ['/my-work', 'My work'], ['/settings', 'Settings'],
  ];
  const tabs = [['/orders', 'Queue', Utensils, waiting], ['/ready', 'Ready', CircleCheck, ready], ['/availability', 'Sold out', Ban], ['/stock', 'Stock', Boxes]];
  const others = pages.filter(([to]) => !tabs.some(([tab]) => tab === to));
  const phoneTitle = pathname.startsWith('/orders') ? 'Queue' : pages.find(([to]) => to === pathname)?.[1].replace(/ \d+$/, '') || 'Alerts';

  return (
    <div className="flex flex-col min-h-dvh">
      <a href="#main" className="fixed left-4 -top-24 focus:top-3 z-[90] px-5 py-3 rounded-full bg-ink text-page font-semibold">Skip to main content</a>
      {wall ? <WallBar now={now} orders={orders} /> : (
        <>
          <header className="hidden lg:flex sticky top-0 z-40 items-center gap-3.5 min-h-[76px] px-5 bg-bar border-b border-line">
            <span className="w-11 h-11 shrink-0 rounded-[14px] bg-brand text-on-brand inline-flex items-center justify-center"><ChefHat className="w-6 h-6" aria-hidden="true" /></span>
            <nav aria-label="Kitchen" className="flex gap-1 flex-1 min-w-0">
              {pages.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `inline-flex items-center min-h-14 px-3 min-[1160px]:px-[18px] rounded-full dx-text whitespace-nowrap transition duration-200 ${isActive ? 'bg-ink text-page' : 'hover:bg-tint'}`}>{label}</NavLink>)}
            </nav>
            <ThemeButton />
            <BellLink />
            <time className="dx-name">{shortClock(now)}</time>
          </header>
          <header className="lg:hidden flex items-center justify-between gap-2 md:gap-4 px-4 md:px-5 pt-[max(1rem,env(safe-area-inset-top))]">
            <p className="dx-title min-w-0 max-md:text-[clamp(1.375rem,6.6vw,2rem)]">{phoneTitle}</p>
            <span className="flex shrink-0 items-center gap-2 md:gap-3 max-md:[&>.dx-round]:w-12 max-md:[&>.dx-round]:h-12"><time className="dx-name max-[379px]:hidden">{shortClock(now)}</time><ThemeButton /><BellLink /></span>
          </header>
        </>
      )}
      <main id="main" tabIndex={-1} className={`flex-1 flex flex-col gap-4 min-w-0 p-4 md:p-5 ${wall ? 'md:!p-6' : 'pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-5'}`}>
        {offlineSince && (
          <Notice kind="error" title={`No connection since ${clock(offlineSince)}`} action={<button type="button" onClick={refreshOrders} className="dx-btn-ghost"><RotateCcw className="w-5 h-5" aria-hidden="true" />Try again</button>}>
            These are the last orders this screen received. New ones appear when the connection is back. Ask the counter for new orders.
          </Notice>
        )}
        <Outlet />
      </main>
      {!wall && (
        <nav aria-label="Kitchen" className="lg:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-bar border-t border-line pb-[env(safe-area-inset-bottom)]">
          {tabs.map(([to, label, Icon, n]) => (
            <NavLink key={to} to={to} className={({ isActive }) => `relative flex flex-col items-center justify-center gap-1 min-h-[68px] text-[13px] font-semibold ${isActive ? 'text-rust' : 'text-soft'}`}>
              <Icon className="w-6 h-6" aria-hidden="true" />{label}{n > 0 && <span className="absolute top-1.5 left-[calc(50%+12px)] min-w-5 px-1 rounded-full bg-brand text-on-brand text-xs font-bold text-center">{n}</span>}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={`flex flex-col items-center justify-center gap-1 min-h-[68px] text-[13px] font-semibold ${others.some(([to]) => to === pathname) ? 'text-rust' : 'text-soft'}`}><Ellipsis className="w-6 h-6" aria-hidden="true" />More</button>
        </nav>
      )}
      <Sheet open={more} title="More" onClose={() => setMore(false)}>
        <ul className="space-y-3">{others.map(([to, label]) => <li key={to}><Link to={to} onClick={() => setMore(false)} className="dx-btn-ghost dx-big">{label}</Link></li>)}</ul>
      </Sheet>
    </div>
  );
};

export default ChefLayout;
