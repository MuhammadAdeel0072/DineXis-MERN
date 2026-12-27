import { useState, useEffect } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import {
    LayoutDashboard,
    Truck,
    Banknote,
    CalendarRange,
    User as UserIcon,
    LogOut,
    Menu as MenuIcon,
    X
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from './BrandingUtils';
import { typographyClasses } from '../utils/typographyClasses';
import ThemeToggle from './ThemeToggle';

const RiderLayout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const { user, logout } = useAuth();
    const { t, i18n } = useTranslation();

    const toggleLanguage = () => {
        const newLang = i18n.language === 'en' ? 'ur' : 'en';
        i18n.changeLanguage(newLang);
        document.documentElement.dir = newLang === 'ur' ? 'rtl' : 'ltr';
    };

    useEffect(() => {
        document.documentElement.dir = i18n.language === 'ur' ? 'rtl' : 'ltr';
    }, [i18n.language]);

    useEffect(() => {
        if (!isSidebarOpen) return;
        const onKey = (e) => { if (e.key === 'Escape') setIsSidebarOpen(false); };
        document.addEventListener('keydown', onKey);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
    }, [isSidebarOpen]);

    const navItems = [
        { path: '/', label: t('dashboard'), icon: LayoutDashboard },
        { path: '/orders', label: t('deliveries'), icon: Truck },
        { path: '/cash', label: t('cash'), icon: Banknote },
        { path: '/my-work', label: t('my_work'), icon: CalendarRange },
        { path: '/profile', label: 'Profile', icon: UserIcon }, // Translation for Profile missing in i18n.js, I'll add it or use default
    ];

    return (
        <div className="flex min-h-dvh bg-charcoal text-soft-white font-sans selection:bg-gold selection:text-charcoal relative">
            <a href="#main" className="dx-skip-link">Skip to main content</a>


            {/* Sidebar Overlay */}
            {isSidebarOpen && (
                <div
                    aria-hidden="true"
                    className="lg:hidden fixed inset-0 bg-black/80 backdrop-blur-sm z-50 transition-opacity"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Premium Sidebar Navigation */}
            <aside id="rider-sidebar" aria-label="Rider" className={`
                fixed top-0 left-0 h-dvh w-[min(18rem,calc(100vw-3rem))] glass border-r border-white/5 z-50 transition-transform duration-500 ease-in-out lg:translate-x-0
                ${isSidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible lg:visible'}
            `}>
                <div className="flex flex-col h-full p-5 sm:p-8 pb-[calc(1.25rem+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain">
                    <div className="mb-8 sm:mb-12 flex items-start justify-between gap-3 shrink-0">
                        <div>
                        <BrandLogo size="md" />
                        <span className={`${typographyClasses.labelSmall} block mt-2 font-black tracking-[0.2em]`}>RIDER TERMINAL</span>
                        </div>
                        <button type="button" onClick={() => setIsSidebarOpen(false)} aria-label="Close rider navigation" className="lg:hidden min-h-[48px] min-w-[48px] flex items-center justify-center text-muted hover:text-white">
                            <X className="w-6 h-6" aria-hidden="true" />
                        </button>
                    </div>

                    <nav aria-label="Rider sections" className="flex-1 min-h-0 space-y-3 sm:space-y-4">
                        {navItems.map((item) => (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                onClick={() => setIsSidebarOpen(false)}
                                className={({ isActive }) =>
                                    `flex items-center min-h-[52px] space-x-4 px-5 py-4 rounded-xl transition-all duration-300 group ${isActive
                                        ? 'bg-gold/10 text-gold border border-gold/20 shadow-[0_0_20px_rgba(212,175,55,0.1)]'
                                        : 'text-soft-white/60 hover:bg-white/5 hover:text-soft-white border border-transparent'
                                    }`
                                }
                            >
                                <item.icon className="w-5 h-5 transition-transform duration-300 group-hover:scale-110" />
                                <span className="text-sm font-bold tracking-wide uppercase tracking-[0.05em]">{item.label}</span>
                            </NavLink>
                        ))}
                    </nav>



                    {/* Standardized Logout - Matching Admin/Chef */}
                    <button
                        type="button"
                        onClick={logout}
                        className="flex items-center min-h-[52px] space-x-4 w-full px-5 py-4 text-crimson hover:bg-crimson/5 rounded-xl transition-all duration-300 group border border-transparent hover:border-crimson/20"
                    >
                        <LogOut className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                        <span className="font-bold tracking-wider text-sm uppercase">LOGOUT</span>
                    </button>
                </div>
            </aside>

            {/* Main Content Area */}
            <main id="main" tabIndex={-1} className="flex-1 min-w-0 lg:ml-72 flex flex-col min-h-dvh">
                {/* Standardized Header */}
                <header className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-8 py-2.5 sm:py-4 pt-[calc(0.625rem+env(safe-area-inset-top))] sm:pt-[calc(1rem+env(safe-area-inset-top))] sticky top-0 bg-charcoal/90 backdrop-blur-xl border-b border-white/5 z-40">
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(true)}
                        aria-expanded={isSidebarOpen}
                        aria-controls="rider-sidebar"
                        aria-label="Open rider navigation"
                        className="lg:hidden min-h-[52px] min-w-[52px] shrink-0 flex items-center justify-center text-gold"
                    >
                        <MenuIcon className="w-6 h-6" aria-hidden="true" />
                    </button>
                    <ThemeToggle />
                    {/* toggleLanguage existed but was never rendered */}
                    <button
                        type="button"
                        onClick={toggleLanguage}
                        aria-label={i18n.language === 'en' ? 'Switch language to Urdu' : 'Switch language to English'}
                        className="dx-btn dx-btn-ghost !min-h-[52px] shrink-0 px-4 text-base"
                    >
                        {i18n.language === 'en' ? 'اردو' : 'EN'}
                    </button>

                    <div className="flex items-center gap-3 sm:gap-6 ml-auto min-w-0">
                        {/* Profile Summary */}
                        <div className="flex items-center gap-2.5 sm:gap-4 pl-3 sm:pl-6 border-l border-white/5 min-w-0">
                            <div className="text-right min-w-0">
                                <p className="text-xs font-bold text-white leading-none truncate max-w-[6rem] sm:max-w-[10rem]">{user?.firstName}</p>
                            </div>
                            {user?.avatar
                                ? <img src={user.avatar} className="w-10 h-10 shrink-0 rounded-md border border-white/10 object-cover" alt="" />
                                : <div className="w-10 h-10 shrink-0 rounded-md border border-white/10 bg-white/5 flex items-center justify-center"><UserIcon className="w-5 h-5 text-gold/40" /></div>
                            }
                        </div>
                    </div>
                </header>

                {/* Main Content Area */}
                <div className="flex-1 min-w-0 p-4 sm:p-8 md:p-12 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-12 relative bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.03),transparent)]">
                    <Outlet />
                </div>

                {/* Mobile bottom navigation: one-thumb access while riding stops */}
                <nav aria-label="Rider quick navigation" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-charcoal/95 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
                    <ul className="grid grid-cols-5">
                        {navItems.map((item) => (
                            <li key={item.path} className="min-w-0">
                                <NavLink
                                    to={item.path}
                                    end={item.path === '/'}
                                    className={({ isActive }) => `flex flex-col items-center justify-center gap-0.5 min-h-[60px] px-1 py-1.5 text-[11px] font-bold ${isActive ? 'text-gold' : 'text-muted'}`}
                                >
                                    <item.icon className="w-6 h-6 shrink-0" aria-hidden="true" />
                                    <span className="truncate max-w-full">{item.label}</span>
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </nav>
            </main>
        </div>
    );
};

export default RiderLayout;
