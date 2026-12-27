import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import apiClient from '../services/apiClient';
import { useNotices } from '../hooks/useNotices';

/** What the restaurant told this customer, newest first. */
const Notifications = () => {
  const { notices, unread, pages, failed, load, markRead } = useNotices();
  const [older, setOlder] = useState({ list: [], page: 1 });
  const [busy, setBusy] = useState(false);
  const known = new Set(notices.map((n) => n._id));
  const all = [...notices, ...older.list.filter((n) => !known.has(n._id))];

  const showOlder = async () => {
    setBusy(true);
    try {
      const { data } = await apiClient.get(`/notifications?page=${older.page + 1}`);
      setOlder({ list: [...older.list, ...data.notifications], page: older.page + 1 });
    } catch (error) {
      console.error('Older notices could not be loaded', error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <h1 className="text-4xl sm:text-5xl font-serif font-bold text-white">Notifications</h1>
        {unread > 0 && <button type="button" onClick={() => markRead({ all: true })} className="dx-btn-ghost">Mark all as read</button>}
      </div>
      {failed && (
        <div role="alert" className="dx-alert-error mb-6">
          <p className="flex-1">Your notifications could not be loaded.</p>
          <button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}
      {all.length === 0 && !failed ? (
        <div className="dx-empty">
          <Bell className="w-12 h-12 text-gold mx-auto mb-4" aria-hidden="true" />
          <h2 className="text-xl text-white font-serif font-bold mb-2">Nothing yet</h2>
          <p className="mb-6">When you order, every step is listed here.</p>
          <Link to="/menu" className="dx-btn-primary">Browse the menu</Link>
        </div>
      ) : (
        <ul className="dx-card divide-y divide-white/5">
          {all.map((notice) => {
            const text = (
              <>
                <span className="flex items-start gap-3">
                  <span aria-hidden="true" className={`mt-2 w-2 h-2 rounded-full shrink-0 ${notice.readAt ? '' : 'bg-gold'}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block dx-break ${notice.readAt ? 'text-muted' : 'text-white font-bold'}`}>{notice.title}{!notice.readAt && <span className="sr-only"> (new)</span>}</span>
                    {notice.body && <span className="block text-sm text-muted dx-break">{notice.body}</span>}
                    <time dateTime={notice.createdAt} className="block text-xs text-muted mt-1">{new Date(notice.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                  </span>
                </span>
              </>
            );
            const read = () => { if (!notice.readAt) markRead({ ids: [notice._id] }); };
            return (
              <li key={notice._id}>
                {notice.order
                  ? <Link to={`/track/${notice.order}`} onClick={read} className="block p-4 sm:px-6 hover:bg-white/5">{text}</Link>
                  : <div className="p-4 sm:px-6">{text}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {older.page < pages && <button type="button" onClick={showOlder} disabled={busy} className="dx-btn-ghost w-full mt-6">{busy ? 'Loading…' : 'Show older'}</button>}
      <p className="dx-help mt-8">You can choose whether we also email you, under <Link to="/profile?tab=notifications" className="underline text-gold">Profile, Notifications</Link>.</p>
    </div>
  );
};

export default Notifications;
