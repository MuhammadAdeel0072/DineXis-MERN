import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IdCard, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isDark, setDark } from '../utils/theme';

const ROLES = { admin: 'Owner', manager: 'Manager', cashier: 'Cashier', waiter: 'Waiter' };
const ITEM = 'flex items-center gap-3 w-full min-h-12 px-3 rounded-[14px] text-left font-semibold text-[15px] hover:bg-tint';

/** Who is signed in, their own pages, the theme, and the way out. */
const AccountMenu = () => {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [dark, setIsDark] = useState(isDark);
  const box = useRef(null);
  const button = useRef(null);
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || '';
  const initials = [user?.firstName, user?.lastName].filter(Boolean).map((n) => n[0]).join('').toUpperCase() || name.charAt(0).toUpperCase();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const onPress = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onPress);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPress); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-label={`Account of ${name}`} onClick={() => setOpen(!open)} className="w-11 h-11 rounded-full bg-peach text-rust text-sm font-semibold hover:brightness-95">{initials}</button>
      {open && (
        <div className="dx-rise absolute right-0 top-full mt-2 z-50 w-64 dx-card shadow-float p-2">
          <p className="px-3 pt-2 pb-3"><span className="block font-bold">{name}</span><span className="block text-sm text-soft">{ROLES[user?.role] || ''}</span></p>
          <Link to="/my-work" onClick={() => setOpen(false)} className={ITEM}><IdCard className="w-5 h-5 text-soft" aria-hidden="true" />My work</Link>
          <Link to="/security" onClick={() => setOpen(false)} className={ITEM}><ShieldCheck className="w-5 h-5 text-soft" aria-hidden="true" />Two-step sign-in</Link>
          <button type="button" onClick={() => { setDark(!dark); setIsDark(!dark); }} className={ITEM}>{dark ? <Sun className="w-5 h-5 text-soft" aria-hidden="true" /> : <Moon className="w-5 h-5 text-soft" aria-hidden="true" />}{dark ? 'Light theme' : 'Dark theme'}</button>
          <button type="button" onClick={logout} className={`${ITEM} text-danger`}><LogOut className="w-5 h-5" aria-hidden="true" />Sign out</button>
        </div>
      )}
    </div>
  );
};

export default AccountMenu;
