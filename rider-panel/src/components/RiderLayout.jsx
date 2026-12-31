import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Banknote, Bike, Calendar, House, RotateCcw, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Logo from './Logo';
import ThemeButton from './ThemeButton';
import { LoadError, Loading, Notice } from './ui';
import { useRider } from '../hooks/useRider';
import { clock } from '../utils/dates';

const TABS = [['/', 'Home', House], ['/orders', 'Deliveries', Bike], ['/cash', 'Cash', Banknote], ['/my-work', 'My work', Calendar], ['/profile', 'Profile', User]];

const RiderLayout = () => {
  const { t } = useTranslation();
  const { error, loadedAt, refreshData } = useRider();
  const { pathname } = useLocation();
  // One delivery and the map have their own buttons at the bottom.
  const busy = pathname.startsWith('/orders/') || pathname === '/route';
  const needsOrders = busy || ['/', '/orders'].includes(pathname);
  const again = <button type="button" onClick={refreshData} className="dx-btn-ghost dx-small"><RotateCcw className="w-4 h-4" aria-hidden="true" />{t('Try again')}</button>;
  const title = error?.offline ? t('No connection') : t('Your deliveries could not be loaded');

  return (
    <div className="flex flex-col min-h-dvh">
      <a href="#main" className="fixed start-4 -top-24 focus:top-3 z-[90] px-5 py-3 rounded-full bg-ink text-page font-semibold">{t('Skip to main content')}</a>
      <header className="hidden lg:flex sticky top-0 z-40 items-center gap-8 min-h-[76px] px-8 bg-bar border-b border-line">
        <Logo />
        <nav aria-label={t('Rider pages')} className="flex gap-1">
          {TABS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `inline-flex items-center min-h-12 px-5 rounded-full font-semibold transition duration-200 ${isActive ? 'bg-ink text-page' : 'hover:bg-tint'}`}>{t(label)}</NavLink>)}
        </nav>
        <ThemeButton className="ms-auto" />
      </header>
      <main id="main" tabIndex={-1} className={`flex-1 flex flex-col gap-4 w-full max-w-[640px] mx-auto min-w-0 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] lg:pt-8 lg:pb-8 ${busy ? '' : 'pb-[calc(6.25rem+env(safe-area-inset-bottom))]'}`}>
        {needsOrders && error && loadedAt && <Notice kind="error" title={title} action={again}>{t('Showing the last details from {{time}}. We keep trying.', { time: clock(loadedAt) })}</Notice>}
        {!needsOrders || loadedAt ? <Outlet /> : (
          <>
            <h1 className="dx-title">{pathname === '/' ? t('Home') : t('Deliveries')}</h1>
            {error ? <LoadError title={title} message={error.message || t('Check your connection and try again.')} onRetry={refreshData} /> : <Loading label={t('Loading your deliveries')} className="space-y-4" height="h-40" />}
          </>
        )}
      </main>
      {!busy && (
        <nav aria-label={t('Rider pages')} className="lg:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-bar border-t border-line pb-[env(safe-area-inset-bottom)]">
          {TABS.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center justify-center gap-1 min-h-[68px] px-0.5 text-xs font-semibold text-center ${isActive ? 'text-ink' : 'text-soft'}`}>
              {({ isActive }) => <><span className={`inline-flex items-center justify-center w-12 h-7 rounded-full transition duration-200 ${isActive ? 'bg-brand text-on-brand' : ''}`}><Icon className="w-5 h-5" aria-hidden="true" /></span>{t(label)}</>}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
};

export default RiderLayout;
