import { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Gift, ShieldCheck, Plug, LayoutDashboard, Utensils, ShoppingBag, Calendar, CreditCard, LogOut, X, Tag, FileText, Users, UserCog, CalendarCheck, Settings, Boxes, History, Store, Banknote, Bike, Wallet, Receipt, Moon, TrendingUp, Armchair, PackageCheck, MapPin, MessageSquare, CalendarRange, Clock, Timer, HandCoins, Building2, ListChecks, IdCard, ChartNoAxesCombined } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { motion } from 'framer-motion';
import { BrandLogo } from './BrandingUtils';
import { mayOpen } from '../utils/pageAccess';

const Sidebar = ({ isOpen, onClose }) => {
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const { logout, can } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isDesktop = windowWidth >= 1024;
  const isVisible = isOpen || isDesktop;

  const menuItems = [
    { title: 'Dashboard', path: '/', icon: LayoutDashboard },
    { title: 'Insights', path: '/insights', icon: ChartNoAxesCombined },
    { title: 'Counter', path: '/counter', icon: Store },
    { title: 'Tables', path: '/tables', icon: Armchair },
    { title: 'Takeaway', path: '/takeaway', icon: PackageCheck },
    { title: 'Menu', path: '/menu', icon: Utensils },
    { title: 'Stock', path: '/stock', icon: Boxes },
    { title: 'Deals', path: '/deals', icon: Tag },
    { title: 'Orders', path: '/orders', icon: ShoppingBag },
    { title: 'Meal Operation', path: '/schedule', icon: Calendar },
    { title: 'Reservations', path: '/reservations', icon: Calendar },
    { title: 'Payments', path: '/payments', icon: CreditCard },
    { title: 'Cash Shifts', path: '/shifts', icon: Banknote },
    { title: 'Riders', path: '/riders', icon: Bike },
    { title: 'Delivery Areas', path: '/areas', icon: MapPin },
    { title: 'Feedback', path: '/feedback', icon: MessageSquare },
    { title: 'Daily Finance', path: '/finance', icon: Wallet },
    { title: 'Expenses', path: '/expenses', icon: Receipt },
    { title: 'Nightly Closing', path: '/closing', icon: Moon },
    { title: 'Profit', path: '/profit', icon: TrendingUp },
    { title: 'Staff', path: '/staff', icon: UserCog },
    { title: 'Roster', path: '/roster', icon: CalendarRange },
    { title: 'Hours', path: '/hours', icon: Clock },
    { title: 'Time Clock', path: '/clock', icon: Timer },
    { title: 'Pay', path: '/pay', icon: HandCoins },
    { title: 'Checklists', path: '/checklists', icon: ListChecks },
    { title: 'Branches', path: '/branches', icon: Building2 },
    // Route existed in App.jsx but had no nav entry, so it was unreachable.
    { title: 'Users', path: '/users', icon: Users },
    { title: 'Loyalty', path: '/loyalty', icon: Gift },
    { title: 'Meal Plans', path: '/subscriptions', icon: CalendarCheck },
    { title: 'Reports', path: '/reports', icon: FileText },
    { title: 'Activity', path: '/activity', icon: History },
    { title: 'Integrations', path: '/integrations', icon: Plug },
    { title: 'Settings', path: '/settings', icon: Settings },
    { title: 'My Work', path: '/my-work', icon: IdCard },
    { title: 'Two-step Sign-in', path: '/security', icon: ShieldCheck },
  ].filter((item) => mayOpen(can, item.path));

  const isCurrent = (path) => (path === '/' ? pathname === '/' : pathname.startsWith(path));

  return (
    <motion.aside
      id="admin-sidebar"
      // Keep the off-canvas sidebar out of the tab order / a11y tree on mobile.
      inert={!isVisible ? true : undefined}
      aria-hidden={!isVisible || undefined}
      initial={false}
      animate={{
        x: isVisible ? 0 : -300,
        opacity: isVisible ? 1 : 0
      }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      className={`
        fixed lg:sticky top-0 left-0 bottom-0 w-72 max-w-[85vw] shrink-0 glass border-r border-white/5
        flex flex-col h-dvh z-[60] shadow-2xl transition-all duration-300 pl-[env(safe-area-inset-left)]
        ${!isVisible ? 'pointer-events-none' : 'pointer-events-auto'}
      `}
    >
      {/* Logo Section */}
      <div className="px-6 sm:px-8 pb-6 sm:pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] sm:pt-[max(2rem,env(safe-area-inset-top))] border-b border-white/5 flex items-center justify-between gap-3">
        <BrandLogo size="md" className="flex-1 min-w-0" />
        {/* Mobile Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="btn-close-gold lg:hidden shrink-0"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Admin" className="flex-1 min-h-0 p-4 sm:p-6 space-y-2 overflow-y-auto overflow-x-clip overscroll-contain">
        {menuItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            onClick={onClose}
            aria-current={isCurrent(item.path) ? 'page' : undefined}
            className={({ isActive }) =>
              `flex items-center space-x-4 min-h-[44px] px-5 py-3.5 rounded-xl transition-all duration-300 group ${isActive
                ? 'bg-gold/10 text-gold border border-gold/20 shadow-[0_0_20px_rgba(212,175,55,0.1)]'
                : 'text-soft-white/60 hover:bg-white/5 hover:text-soft-white border border-transparent'
              }`
            }
          >
            <item.icon className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" aria-hidden="true" />
            <span className="font-semibold tracking-wide min-w-0 break-words">{item.title}</span>
          </NavLink>
        ))}
      </nav>

      <div className="px-4 sm:px-6 pt-4 sm:pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-white/5">
        <button
          type="button"
          onClick={logout}
          className="flex items-center space-x-4 w-full min-h-[44px] px-5 py-3.5 text-crimson hover:bg-crimson/5 rounded-xl transition-all duration-300 group border border-transparent hover:border-crimson/20"
        >
          <LogOut className="w-5 h-5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
          <span className="font-bold tracking-wider">LOGOUT</span>
        </button>
      </div>
    </motion.aside>
  );
};

export default Sidebar;
