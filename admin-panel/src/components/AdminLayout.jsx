import { useEffect, useState } from 'react';
import { useLocation, Link, Outlet } from 'react-router-dom';
import { LayoutDashboard, Search } from 'lucide-react';
import { socket } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { mayOpen } from '../utils/pageAccess';
import { GROUPS } from '../utils/navigation';
import { NavGroups, Rail, Sidebar } from './Sidebar';
import AccountMenu from './AccountMenu';
import ThemeButton from './ThemeButton';
import BranchPicker from './BranchPicker';
import Dialog from './Dialog';
import GlobalSearch from './GlobalSearch';
import Logo from './Logo';
import NotificationTray from './NotificationTray';

/** The pages of one group, for the tablet's icon rail. */
const GroupPages = ({ name, onGo }) => {
  const { can } = useAuth();
  return (
    <nav aria-label={name} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {GROUPS.find((g) => g.name === name).pages.filter(([, path]) => mayOpen(can, path)).map(([title, path, Icon]) => (
        <Link key={path} to={path} onClick={onGo} className="dx-card flex flex-col gap-3 p-4 font-semibold hover:bg-tint"><Icon className="w-6 h-6 text-rust" aria-hidden="true" />{title}</Link>
      ))}
    </nav>
  );
};

const AdminLayout = () => {
  // What is open over the page: 'menu', 'search' or the name of a group.
  const [open, setOpen] = useState('');
  const { pathname } = useLocation();
  const close = () => setOpen('');

  useEffect(() => {
    socket.emit('joinAdmin');
    socket.emit('joinKitchen');
  }, []);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="dx-skip-link">Skip to main content</a>
      <Sidebar />
      <Rail onOpen={setOpen} />
      <div className="relative flex-1 min-w-0">
        {/* Wide screens have a bar; on smaller ones the buttons stand beside the page's title. */}
        <header className="absolute z-30 top-[calc(1.25rem+env(safe-area-inset-top))] right-5 md:top-6 md:right-6 xl:static flex items-center gap-2 xl:gap-3.5 xl:h-[76px] xl:px-8">
          <GlobalSearch className="hidden xl:block w-[360px]" />
          <span className="hidden xl:block flex-1" />
          <BranchPicker className="hidden xl:block w-52" />
          <button type="button" onClick={() => setOpen('search')} aria-label="Search" className="dx-round hidden md:inline-flex xl:hidden"><Search className="w-5 h-5" aria-hidden="true" /></button>
          {/* On phones only the first page has room for it; elsewhere it is in the menu. */}
          <ThemeButton className={pathname === '/' ? '' : 'max-md:!hidden'} />
          <NotificationTray />
          <div className="hidden md:block"><AccountMenu /></div>
          <button type="button" onClick={() => setOpen('menu')} aria-label="Open the menu" className="dx-round md:hidden"><LayoutDashboard className="w-5 h-5" aria-hidden="true" /></button>
        </header>
        <main id="main" tabIndex={-1} className="dx-main outline-none px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] md:p-6 xl:px-8 xl:pt-3 xl:pb-14 max-w-[1500px] 2xl:mx-auto">
          <Outlet />
        </main>
      </div>
      {open === 'menu' && (
        <Dialog title="Menu" onClose={close}>
          <div className="flex items-center justify-between gap-3 mb-4"><Link to="/" onClick={close}><Logo className="text-xl" /></Link><AccountMenu /></div>
          <GlobalSearch onGo={close} className="mb-3" />
          <BranchPicker className="mb-4" />
          <NavGroups onGo={close} />
        </Dialog>
      )}
      {open === 'search' && <Dialog title="Search" onClose={close}><div className="min-h-64"><GlobalSearch onGo={close} /><BranchPicker className="mt-4" /></div></Dialog>}
      {open && !['menu', 'search'].includes(open) && <Dialog title={open} onClose={close} wide><GroupPages name={open} onGo={close} /></Dialog>}
    </div>
  );
};

export default AdminLayout;
