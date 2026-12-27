const PageTitle = ({ title, children, actions }) => (
  <header className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">{title}</h1>
      {children && <p className="text-muted mt-2 text-sm max-w-2xl">{children}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
  </header>
);

export default PageTitle;
