import { useState, useEffect } from "react";
import { Outlet, NavLink } from "react-router-dom";
import Sidebar from "./Sidebar";
import { Menu as MenuIcon, Clock, LayoutDashboard, Utensils, CheckCircle, Bell, Settings } from "lucide-react";
import { useAlertContext } from "../hooks/useAlertContext";
import { joinKitchen } from "../services/socket";
import NotificationTray from "./NotificationTray";
import ThemeToggle from "./ThemeToggle";

const ChefLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { alerts } = useAlertContext();
  const unreadCount = alerts.filter((a) => !a.read).length;
  const bottomNav = [
    { path: '/', label: 'Home', icon: LayoutDashboard },
    { path: '/orders', label: 'Queue', icon: Utensils },
    { path: '/ready', label: 'Ready', icon: CheckCircle },
    { path: '/alerts', label: 'Alerts', icon: Bell, badge: unreadCount },
    { path: '/settings', label: 'Settings', icon: Settings },
  ];
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    try {
      joinKitchen();
    } catch (error) {
      console.error("Socket initialization failed", error);
    }

    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setIsSidebarOpen(false); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [isSidebarOpen]);

  return (
    <div className="flex min-h-dvh bg-charcoal text-soft-white selection:bg-gold selection:text-charcoal relative">
      <a href="#main" className="dx-skip-link">Skip to main content</a>
      
      
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}


      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      
      <main id="main" tabIndex={-1} className="flex-1 min-w-0 flex flex-col bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.05),transparent)] relative">
        {/* Mobile/tablet top bar: navigation, clock and alerts stay reachable
            (previously alerts existed only in the desktop header and the
            floating menu button covered content while scrolling). */}
        <header className="lg:hidden sticky top-0 z-[45] flex items-center gap-2 px-3 sm:px-4 pt-[env(safe-area-inset-top)] bg-charcoal/90 backdrop-blur-xl border-b border-white/5">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            aria-expanded={isSidebarOpen}
            aria-controls="chef-sidebar"
            aria-label="Open kitchen navigation"
            className="min-h-[52px] min-w-[52px] shrink-0 flex items-center justify-center rounded-2xl text-gold"
          >
            <MenuIcon className="w-6 h-6" aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0 py-2">
            <p className="text-sm font-black uppercase tracking-widest text-soft-white truncate">Kitchen station</p>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-gold">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-mono">{currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-success animate-pulse shrink-0"></span>
              <span className="uppercase tracking-wide">Online</span>
            </p>
          </div>
          <ThemeToggle />
          <NotificationTray idSuffix="-mobile" />
        </header>
        {/* Top Header Stats */}
        <header className="hidden lg:flex items-center justify-end px-10 py-6 border-b border-white/5 bg-charcoal/50 backdrop-blur-xl sticky top-0 z-10">
          <div className="flex items-center gap-6">
            <ThemeToggle />
            {/* Notification Tray */}
            <NotificationTray />

            <div className="w-px h-8 bg-white/10 mx-2"></div>

            <div className="flex flex-col items-end">
              <span className="text-[10px] font-black text-gold/40 tracking-[0.2em]">KITCHEN TIME</span>
              <div className="flex items-center gap-2 text-gold font-mono font-bold">
                <Clock className="w-4 h-4" />
                {currentTime.toLocaleTimeString()}
              </div>
            </div>

            <div className="w-px h-8 bg-white/10"></div>
            
            <div className="flex flex-col items-end">
              <span className="text-[10px] font-black text-gold/40 tracking-[0.2em]">STATION STATUS</span>
              <span className="text-white font-bold text-xs uppercase tracking-widest flex items-center gap-2">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-success animate-pulse"></span>
                ONLINE
              </span>
            </div>
          </div>
        </header>

        <section className="flex-1 min-w-0 p-4 sm:p-6 md:p-8 lg:p-10 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-10">
            <div className="max-w-7xl mx-auto min-w-0">
                <Outlet />
            </div>
        </section>

        {/* Mobile bottom navigation: one-thumb access to every queue */}
        <nav aria-label="Kitchen quick navigation" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-charcoal/95 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
          <ul className="grid grid-cols-5">
            {bottomNav.map((item) => (
              <li key={item.path} className="min-w-0">
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) => `relative flex flex-col items-center justify-center gap-0.5 min-h-[60px] px-1 py-1.5 text-[11px] font-bold ${isActive ? 'text-gold' : 'text-muted'}`}
                >
                  <item.icon className="w-6 h-6 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-full">{item.label}</span>
                  {item.badge > 0 && (
                    <span aria-label={`${item.badge} unread alerts`} className="absolute top-1 right-[calc(50%-1.25rem)] min-w-[20px] h-5 px-1 bg-crimson rounded-full flex items-center justify-center text-[10px] font-black text-white">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </main>
    </div>
  );
};

export default ChefLayout;
