import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, Utensils } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { mayOpen } from '../utils/pageAccess';
import { GROUPS, MY_WORK, isAt } from '../utils/navigation';
import Logo from './Logo';

const PageLink = ({ page: [title, path, Icon], onGo }) => (
  <NavLink to={path} end={path === '/'} onClick={onGo} className={({ isActive }) => `flex items-center gap-3 min-h-11 px-3 rounded-[14px] text-[15px] transition duration-200 ${isActive ? 'bg-peach text-ink font-semibold [&>svg]:text-rust' : 'text-soft font-medium hover:bg-tint hover:text-ink'}`}>
    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />{title}
  </NavLink>
);

/** The groups someone may open. Only the current group is open. */
export const NavGroups = ({ onGo }) => {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const groups = GROUPS.map((g) => ({ ...g, pages: g.pages.filter(([, path]) => mayOpen(can, path)) })).filter((g) => g.pages.length);
  const current = groups.find((g) => g.pages.some(([, path]) => isAt(pathname, path)))?.name;
  const [choice, setChoice] = useState({});
  // A choice counts until the page changes to another group.
  const open = choice.at === current ? choice.name : current || groups[0]?.name;
  return (
    <>
      <nav aria-label="Admin" className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 pb-4">
        {groups.map(({ name, icon: Icon, pages }) => {
          const isOpen = open === name;
          return (
            <div key={name}>
              <button type="button" aria-expanded={isOpen} onClick={() => setChoice({ at: current, name: isOpen ? '' : name })} className="flex items-center gap-2.5 w-full min-h-11 px-3 rounded-[14px] text-left font-semibold text-[15px] hover:bg-tint">
                <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" /><span className="flex-1 min-w-0">{name}</span>
                {isOpen ? <ChevronDown className="w-4 h-4 text-soft" aria-hidden="true" /> : <ChevronRight className="w-4 h-4 text-soft" aria-hidden="true" />}
              </button>
              {isOpen && <div className="pl-3 pb-2 space-y-0.5">{pages.map((page) => <PageLink key={page[1]} page={page} onGo={onGo} />)}</div>}
            </div>
          );
        })}
      </nav>
      <PageLink page={MY_WORK} onGo={onGo} />
    </>
  );
};

/** From 1280 px: every group with its name. */
export const Sidebar = () => (
  <aside className="hidden xl:flex flex-col w-[248px] shrink-0 h-dvh sticky top-0 bg-card border-r border-line pt-6 px-4 pb-4">
    <Link to="/" className="px-2 pb-[18px] self-start rounded-xl"><Logo className="text-xl" /></Link>
    <NavGroups />
  </aside>
);

/** Tablets: an icon for each group, which opens its pages. */
export const Rail = ({ onOpen }) => {
  const { can } = useAuth();
  const { pathname } = useLocation();
  return (
    <aside className="hidden md:flex xl:hidden flex-col items-center gap-1.5 w-[88px] shrink-0 h-dvh sticky top-0 overflow-y-auto no-scrollbar bg-card border-r border-line py-6 px-2">
      <Link to="/" aria-label="DineXis" className="w-11 h-11 mb-3.5 shrink-0 rounded-[13px] bg-brand text-on-brand inline-flex items-center justify-center"><Utensils className="w-[22px] h-[22px]" aria-hidden="true" /></Link>
      <nav aria-label="Admin" className="space-y-1.5">
        {GROUPS.filter((g) => g.pages.some(([, path]) => mayOpen(can, path))).map(({ name, short, icon: Icon, pages }) => {
          const on = pages.some(([, path]) => isAt(pathname, path));
          return (
            <button key={name} type="button" aria-haspopup="dialog" aria-label={name} aria-current={on ? 'true' : undefined} onClick={() => onOpen(name)} className={`flex flex-col items-center justify-center gap-1 w-[72px] h-16 rounded-2xl text-[13px] font-medium transition duration-200 ${on ? 'bg-peach text-ink [&>svg]:text-rust' : 'text-soft hover:bg-tint'}`}>
              <Icon className="w-[22px] h-[22px]" aria-hidden="true" />{short || name}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
