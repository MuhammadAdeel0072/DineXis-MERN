import { useLocation } from 'react-router-dom';

/** The page's name, a line about it, and its main buttons. */
const PageTitle = ({ title, children, actions }) => {
  const { pathname } = useLocation();
  return (
  <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
    <div className="min-w-0 max-xl:w-full">
      {/* The bell and the menu stand to the right of the title below 1280 px. */}
      <h1 className={`dx-title min-h-11 xl:min-h-0 flex items-center ${pathname === '/' ? 'pr-[9.75rem]' : 'pr-[6.5rem]'} md:pr-[14.25rem] xl:pr-0`}>{title}</h1>
      {children && <div className="text-soft text-[15px] mt-1 max-w-2xl">{children}</div>}
    </div>
    {actions && <div className="flex flex-wrap gap-2.5 min-w-0 max-w-full">{actions}</div>}
  </header>
  );
};

export default PageTitle;
