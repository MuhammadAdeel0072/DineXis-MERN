import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty, Notice, PageHead } from '../components/ui';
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
    <div className="dx-narrow pb-8">
      <PageHead title="Notifications" back>{unread > 0 && <button type="button" onClick={() => markRead({ all: true })} className="dx-link">Mark all as read</button>}</PageHead>
      {failed && <Notice kind="error" className="mb-5" title="Your notifications could not be loaded" action={<button type="button" onClick={load} className="dx-btn-ghost dx-small">Try again</button>} />}
      {all.length === 0 && !failed ? <Empty icon={Bell} title="Nothing yet" action={<Link to="/menu" className="dx-btn-primary">See the menu</Link>}>When you order, every step is listed here.</Empty> : all.length > 0 && (
        <ul className="dx-card divide-y divide-line overflow-hidden">
          {all.map((notice) => {
            const text = (
              <>
                <span className="flex items-start gap-3">
                  <span aria-hidden="true" className={`mt-2 w-2 h-2 rounded-full shrink-0 ${notice.readAt ? '' : 'bg-brand'}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block dx-break ${notice.readAt ? 'text-soft' : 'font-bold'}`}>{notice.title}{!notice.readAt && <span className="sr-only"> (new)</span>}</span>
                    {notice.body && <span className="block text-sm text-soft dx-break">{notice.body}</span>}
                    <time dateTime={notice.createdAt} className="block text-xs text-soft mt-1">{new Date(notice.createdAt).toLocaleString('en-GB', { hour12: true, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>
                  </span>
                </span>
              </>
            );
            const read = () => { if (!notice.readAt) markRead({ ids: [notice._id] }); };
            return (
              <li key={notice._id}>
                {notice.order
                  ? <Link to={`/track/${notice.order}`} onClick={read} className="block p-4 sm:px-6 hover:bg-tint">{text}</Link>
                  : <div className="p-4 sm:px-6">{text}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {older.page < pages && <button type="button" onClick={showOlder} disabled={busy} className="dx-btn-ghost w-full mt-6">{busy ? 'Loading…' : 'Show older'}</button>}
      <p className="dx-help mt-8">You can choose whether we also email you, in your <Link to="/settings" className="underline text-rust">settings</Link>.</p>
    </div>
  );
};

export default Notifications;
