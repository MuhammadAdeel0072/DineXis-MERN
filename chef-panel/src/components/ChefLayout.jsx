import { useState, useEffect } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import { Menu as MenuIcon, Clock } from "lucide-react";
import { joinKitchen } from "../services/socket";
import NotificationTray from "./NotificationTray";

const ChefLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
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
    return () => document.removeEventListener('keydown', onKey);
  }, [isSidebarOpen]);

  return (
    <div className="flex min-h-screen bg-charcoal text-soft-white selection:bg-gold selection:text-charcoal relative overflow-x-hidden">
      <a href="#main" className="dx-skip-link">Skip to main content</a>
      
      
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Mobile Header Toggle */}
      <button
        type="button"
        onClick={() => setIsSidebarOpen(true)}
        aria-expanded={isSidebarOpen}
        aria-controls="chef-sidebar"
        aria-label="Open kitchen navigation"
        className="lg:hidden fixed top-6 left-6 z-40 min-h-[48px] min-w-[48px] flex items-center justify-center bg-charcoal border border-white/10 rounded-2xl text-gold shadow-2xl backdrop-blur-md"
      >
        <MenuIcon className="w-6 h-6" aria-hidden="true" />
      </button>

      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      
      <main id="main" tabIndex={-1} className="flex-1 min-w-0 flex flex-col overflow-y-auto bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.05),transparent)] relative mt-20 lg:mt-0">
        {/* Top Header Stats */}
        <header className="hidden lg:flex items-center justify-end px-10 py-6 border-b border-white/5 bg-charcoal/50 backdrop-blur-xl sticky top-0 z-10">
          <div className="flex items-center gap-6">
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

        <section className="p-4 sm:p-6 md:p-8 lg:p-10 transition-all duration-300">
            <div className="max-w-7xl mx-auto">
                <Outlet />
            </div>
        </section>
      </main>
    </div>
  );
};

export default ChefLayout;
