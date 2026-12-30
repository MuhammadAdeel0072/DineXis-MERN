/** Previous / next buttons for a list the server pages. */
const Pager = ({ page, pages, total, onPage, children }) => (total > 0 || children) && (
  <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-t border-line">
    <p className="text-sm text-soft">{total} {total === 1 ? 'entry' : 'entries'} · page {page} of {pages}</p>
    {children}
    <div className="flex gap-2">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="dx-btn-ghost dx-small">Previous</button>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="dx-btn-ghost dx-small">Next</button>
    </div>
  </div>
);

export default Pager;
