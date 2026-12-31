import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../services/apiClient';
import { NoticeContext } from '../hooks/useNotices';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';
import { useNewest } from '../hooks/useNewest';

const NONE = { notices: [], unread: 0, pages: 1, failed: false };
const EVERY = 30000; // without live updates

/** Keeps the list of notices fresh, and shows new ones as they arrive. */
export const NoticeProvider = ({ children }) => {
  const { user, isSignedIn } = useAuth();
  const { socket, refresh } = useSocket();
  const owner = isSignedIn ? user?._id : undefined;
  const [state, setState] = useState({ owner: undefined, ...NONE });
  const seen = useRef(null); // ids already on the screen; null until the first list

  const newest = useNewest();
  const load = useCallback(async () => {
    if (!owner) return;
    const isNewest = newest();
    try {
      const { data } = await apiClient.get('/notifications');
      if (!isNewest()) return;
      const fresh = seen.current && data.notifications.filter((n) => !n.readAt && !seen.current.has(n._id));
      seen.current = new Set([...(seen.current || []), ...data.notifications.map((n) => n._id)]);
      setState({ owner, notices: data.notifications, unread: data.unread, pages: data.pages, failed: false });
      if (fresh?.length) {
        toast(fresh[0].title, { id: 'notice', duration: 6000 });
        refresh('orderUpdate');
      }
    } catch (error) {
      console.error('Notices could not be loaded', error);
      if (isNewest()) setState((old) => ({ ...(old.owner === owner ? old : NONE), owner, failed: true }));
    }
  }, [owner, refresh, newest]);

  useEffect(() => {
    seen.current = null;
    if (!owner) return undefined;
    const first = setTimeout(load, 0);
    const timer = setInterval(() => { if (!socket.connected && document.visibilityState === 'visible') load(); }, EVERY);
    // Back from another app, or online again: what was missed is on the server.
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    socket.on('connect', load);
    socket.on('notification', load);
    return () => {
      clearTimeout(first); clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      socket.off('connect', load); socket.off('notification', load);
    };
  }, [owner, load, socket]);

  const markRead = useCallback(async (body) => {
    try { await apiClient.post('/notifications/read', body); await load(); } catch (error) { console.error('Could not mark as read', error); }
  }, [load]);

  const shown = state.owner === owner ? state : NONE;
  return <NoticeContext.Provider value={{ ...shown, load, markRead }}>{children}</NoticeContext.Provider>;
};
