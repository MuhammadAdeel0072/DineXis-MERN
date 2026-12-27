/** Previous / next buttons for a list the server pages. */
const Pager = ({ page, pages, total, onPage, children }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-t border-white/5">
    <p className="text-xs font-bold text-muted">{total} {total === 1 ? 'entry' : 'entries'} · page {page} of {pages}</p>
    {children}
    <div className="flex gap-2">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="dx-btn-ghost disabled:opacity-30">Previous</button>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="dx-btn-ghost disabled:opacity-30">Next</button>
    </div>
  </div>
);

export default Pager;
