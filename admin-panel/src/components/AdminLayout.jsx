import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import ThemeToggle from './ThemeToggle';
import NotificationTray from './NotificationTray';
import BranchPicker from './BranchPicker';
import { socket } from '../services/api';
import { useEffect, useRef, useState } from 'react';
import { Menu as MenuIcon } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const AdminLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const toggleRef = useRef(null);
  const { user } = useAuth();
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || '';
  const role = { admin: 'Owner', manager: 'Manager', cashier: 'Cashier', waiter: 'Waiter' }[user?.role] || '';

  useEffect(() => {
    socket.emit('joinAdmin');
    socket.emit('joinKitchen');
  }, []);

  // Esc closes the mobile sidebar and returns focus to its toggle.
  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsSidebarOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isSidebarOpen]);

  return (
    <div className="flex h-dvh w-full max-w-full bg-charcoal text-soft-white selection:bg-gold selection:text-charcoal overflow-hidden relative font-sans">
      <a href="#main" className="dx-skip-link">Skip to main content</a>

      {/* Admin header utilities */}
      <header className="fixed top-0 left-0 right-0 h-[calc(5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] bg-charcoal/50 backdrop-blur-xl border-b border-white/5 z-40 flex items-center justify-between gap-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] lg:pl-[max(2.5rem,env(safe-area-inset-left))] lg:pr-[max(2.5rem,env(safe-area-inset-right))]">
        <div className="flex items-center gap-4 min-w-0">
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setIsSidebarOpen((open) => !open)}
            aria-expanded={isSidebarOpen}
            aria-controls="admin-sidebar"
            aria-label={isSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden dx-touch inline-flex items-center justify-center p-2.5 bg-white/5 border border-white/10 rounded-xl text-gold"
          >
            <MenuIcon className="w-5 h-5" aria-hidden="true" />
          </button>
          <BranchPicker />
        </div>

        <div className="flex items-center gap-3 sm:gap-6 min-w-0 shrink-0">
          <ThemeToggle />
          <NotificationTray />
          <div className="h-8 w-px bg-white/10 hidden min-[400px]:block" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-[10px] font-black uppercase tracking-widest text-gold leading-none pb-1">{role}</p>
              <p className="text-xs font-bold text-soft-white/60">{name}</p>
            </div>
            <div
              className="w-10 h-10 shrink-0 rounded-full border-2 border-gold/30 bg-gold/10 flex items-center justify-center font-serif italic font-bold text-gold"
              role="img"
              aria-label={`Signed in as ${name}`}
            >
              {name.charAt(0).toUpperCase()}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile overlay: tapping outside the sidebar closes it. */}
      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden cursor-default touch-none overscroll-contain"
        />
      )}

      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <main
        id="main"
        tabIndex={-1}
        className="flex-1 min-w-0 overflow-y-auto overflow-x-clip overscroll-contain pt-4 sm:pt-6 md:pt-8 lg:pt-10 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-[max(2rem,env(safe-area-inset-bottom))] lg:pb-[max(2.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] md:pl-[max(2rem,env(safe-area-inset-left))] md:pr-[max(2rem,env(safe-area-inset-right))] lg:pl-[max(2.5rem,env(safe-area-inset-left))] lg:pr-[max(2.5rem,env(safe-area-inset-right))] bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.05),transparent)] relative mt-[calc(5rem+env(safe-area-inset-top))] transition-all duration-300 focus:outline-none"
      >
        <div className="max-w-7xl mx-auto min-w-0">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
