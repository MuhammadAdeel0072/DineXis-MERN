import { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Utensils,
  LogOut,
  X,
  CheckCircle,
  Bell,
  Ban,
  Boxes,
  CalendarRange,
  Settings
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { motion } from 'framer-motion';
import { BrandLogo } from './BrandingUtils';
import { typographyClasses } from '../utils/typographyClasses';

const Sidebar = ({ isOpen, onClose }) => {
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const { logout } = useAuth();

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isDesktop = windowWidth >= 1024;

  const menuItems = [
    { title: 'Dashboard', path: '/', icon: LayoutDashboard },
    { title: 'Live Queue', path: '/orders', icon: Utensils },
    { title: 'Ready Queue', path: '/ready', icon: CheckCircle },
    { title: 'Sold Out', path: '/availability', icon: Ban },
    { title: 'Stock', path: '/stock', icon: Boxes },
    { title: 'My Work', path: '/my-work', icon: CalendarRange },
    { title: 'Alerts', path: '/alerts', icon: Bell },
    { title: 'Settings', path: '/settings', icon: Settings },
  ];

  return (
    <motion.aside
      id="chef-sidebar"
      aria-label="Kitchen"
      inert={!isOpen && !isDesktop ? true : undefined}
      initial={false}
      animate={{
        x: isOpen || isDesktop ? 0 : -320,
        opacity: isOpen || isDesktop ? 1 : 0
      }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      className={`
        fixed lg:sticky top-0 left-0 bottom-0 w-[min(18rem,calc(100vw-3rem))] glass border-r border-white/5
        flex flex-col h-dvh lg:h-screen z-[60] shadow-2xl transition-all duration-300
        ${!isOpen && !isDesktop ? 'pointer-events-none' : 'pointer-events-auto'}
      `}
    >
      {/* Logo Section */}
      <div className="p-5 sm:p-8 border-b border-white/5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex flex-col flex-1 min-w-0">
          <BrandLogo size="md" />
          <span className={`${typographyClasses.labelSmall} mt-2`}>PRO KITCHEN STATION</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close kitchen navigation"
          className="lg:hidden min-h-[48px] min-w-[48px] flex items-center justify-center hover:bg-white/5 rounded-xl text-muted hover:text-white transition-colors"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Kitchen sections" className="flex-1 min-h-0 p-4 sm:p-6 space-y-3 overflow-y-auto overscroll-contain">
        {menuItems?.map((item, idx) => (
          <NavLink
            key={item?.path || idx}
            to={item?.path || '#'}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center min-h-[52px] space-x-4 px-5 py-4 rounded-xl transition-all duration-300 group ${isActive
                ? 'bg-gold/10 text-gold border border-gold/20 shadow-[0_0_20px_rgba(212,175,55,0.1)]'
                : 'text-soft-white/60 hover:bg-white/5 hover:text-soft-white border border-transparent'
              }`
            }
          >
            {item?.icon && <item.icon className="w-5 h-5 mr-4 ml-0 transition-transform duration-300 group-hover:scale-110" />}
            <span className="font-bold tracking-wide uppercase text-sm tracking-[0.05em]">{item?.title || 'Unknown Page'}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] border-t border-white/5 shrink-0">
        <button
          type="button"
          onClick={logout}
          className="flex items-center min-h-[52px] space-x-4 w-full px-5 py-4 text-crimson hover:bg-crimson/5 rounded-xl transition-all duration-300 group border border-transparent hover:border-crimson/20"
        >
          <LogOut className="w-5 h-5 mr-4 group-hover:translate-x-1 transition-transform" />
          <span className="font-bold tracking-wider text-sm uppercase">LOGOUT</span>
        </button>
      </div>
    </motion.aside>
  );
};

export default Sidebar;
