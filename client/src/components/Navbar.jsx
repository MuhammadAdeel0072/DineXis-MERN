import { Link, NavLink, useLocation } from 'react-router-dom';
import { Armchair, Bell, Heart, House, Search, ShoppingBag, UserRound, Utensils } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useHours } from '../hooks/useHours';
import { useNotices } from '../hooks/useNotices';
import { useBusinessSettings } from '../services/settingsService';
import { hour } from '../utils/money';
import Logo from './Logo';
import ThemeButton from './ThemeButton';

const LINKS = [['Home', '/'], ['Menu', '/menu'], ['Orders', '/orders'], ['Plans', '/plans'], ['Table', '/reservation']];
const TABS = [['Home', '/', House], ['Menu', '/menu', Utensils], ['Orders', '/orders', ShoppingBag], ['Table', '/reservation', Armchair], ['Profile', '/profile', UserRound]];

export const BellLink = () => {
  const { isSignedIn } = useAuth();
  const { unread } = useNotices();
  if (!isSignedIn) return null;
  return <Link to="/notifications" aria-label={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'} className="dx-round"><Bell className="w-5 h-5" aria-hidden="true" />{unread > 0 && <span aria-hidden="true" className="dx-dot" />}</Link>;
};
export const BagLink = () => {
  const { state } = useCart();
  const count = state.cartItems.reduce((sum, item) => sum + item.qty, 0);
  return <Link to="/cart" aria-label={count > 0 ? `Cart, ${count} items` : 'Cart'} className="dx-round"><ShoppingBag className="w-5 h-5" aria-hidden="true" />{count > 0 && <span aria-hidden="true" className="dx-dot" />}</Link>;
};
export const Avatar = ({ user, className = 'w-11 h-11 text-sm' }) => {
  const letters = [user?.firstName, user?.lastName].map((name) => name?.[0]).filter(Boolean).join('').toUpperCase();
  return user?.avatar
    ? <img src={user.avatar} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
    : <span aria-hidden="true" className={`${className} shrink-0 rounded-full bg-peach text-rust font-bold inline-flex items-center justify-center`}>{letters || <UserRound className="w-5 h-5" />}</span>;
};

/** Tablets and computers. On phones each page has a top of its own. */
const Navbar = () => {
  const { user, isSignedIn } = useAuth();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[1000] dx-btn-primary">Skip to content</a>
      <header className="relative z-30 hidden md:block">
        <div className="dx-wide grid grid-cols-[1fr_auto_1fr] items-center gap-4 h-[96px] lg:h-[102px]">
          <Link to="/" aria-label="DineXis home" className="justify-self-start inline-flex items-center min-h-[44px]"><Logo /></Link>
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 p-1.5 rounded-full bg-card shadow-card">
            {LINKS.map(([name, path]) => (
              <NavLink key={path} to={path} end={path === '/'} className={({ isActive }) => `inline-flex items-center min-h-[44px] px-5 rounded-full font-semibold text-sm transition duration-200 ${isActive ? 'bg-brand text-on-brand' : 'hover:bg-tint'}`}>{name}</NavLink>
            ))}
          </nav>
          <div className="col-start-3 justify-self-end flex items-center gap-2.5">
            <Link to="/menu?search" aria-label="Search the menu" className="dx-round lg:hidden"><Search className="w-5 h-5" aria-hidden="true" /></Link>
            {isSignedIn && <Link to="/favourites" aria-label="Favourites" className="dx-round hidden lg:inline-flex"><Heart className="w-5 h-5" aria-hidden="true" /></Link>}
            <ThemeButton />
            <BellLink />
            <BagLink />
            {isSignedIn
              ? <Link to="/profile" aria-label="My profile" className="rounded-full"><Avatar user={user} /></Link>
              : <Link to="/signin" className="dx-btn-primary dx-small">Sign in</Link>}
          </div>
        </div>
      </header>
    </>
  );
};

/** The main pages, at the bottom of phones and tablets. */
export const TabBar = () => {
  const { pathname, search } = useLocation();
  // Pages with a button of their own at the bottom keep that place on phones.
  const main = ['/', '/menu', '/orders', '/order-history', '/reservation'].includes(pathname) || (pathname === '/profile' && !search.includes('tab='));
  if (pathname.startsWith('/admin') || pathname === '/signin') return null;
  return (
    <>
      <div aria-hidden="true" className={`${main ? 'h-[84px]' : 'hidden md:block h-[84px]'} lg:hidden shrink-0`} />
      <nav aria-label="Main" className={`${main ? '' : 'hidden md:block'} lg:hidden fixed inset-x-0 bottom-0 z-30 bg-card border-t border-line pb-[env(safe-area-inset-bottom)]`}>
        <ul className="flex justify-around max-w-[640px] mx-auto px-1 pt-2.5 pb-2">
          {TABS.map(([name, path, Icon]) => {
            const active = path === '/' ? pathname === '/' : pathname.startsWith(path) || (path === '/orders' && /^\/(order|track)/.test(pathname)) || (path === '/menu' && /^\/(cart|checkout)/.test(pathname));
            return (
              <li key={path} className="flex-1">
                <Link to={path} aria-current={active ? 'page' : undefined} className={`flex flex-col items-center justify-center gap-1 min-h-[52px] rounded-2xl text-xs ${active ? 'font-bold text-ink' : 'text-soft'}`}>
                  <span className={`inline-flex items-center justify-center w-[52px] h-[30px] rounded-full transition duration-200 ${active ? 'bg-brand text-on-brand' : ''}`}><Icon className="w-5 h-5" aria-hidden="true" /></span>{name}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
};

export const Footer = () => {
  const { settings } = useBusinessSettings();
  const { today } = useHours();
  return (
    <footer className="hidden lg:block bg-tint mt-20">
      <div className="dx-wide flex items-center justify-between gap-8 py-6">
        <Logo className="text-xl" />
        <div className="flex flex-wrap items-center justify-end gap-x-7 text-[15px] text-soft">
          <Link to="/help" className="inline-flex items-center min-h-[44px] font-medium text-ink hover:underline">Help</Link>
          <Link to="/reservation" className="inline-flex items-center min-h-[44px] font-medium text-ink hover:underline">Book a table</Link>
          {today && <span>{today.isOpen ? `Open today: ${hour(today.openTime)} to ${hour(today.closeTime)}` : 'Closed today'}</span>}
          {settings?.businessPhone && <a href={`tel:${settings.businessPhone}`} className="inline-flex items-center min-h-[44px] hover:underline">{settings.businessPhone}</a>}
        </div>
      </div>
    </footer>
  );
};

export default Navbar;
