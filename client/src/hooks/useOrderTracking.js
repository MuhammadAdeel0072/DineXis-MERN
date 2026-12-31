import { useCallback, useEffect, useState } from 'react';
import { getOrderById } from '../services/orderService';
import { useSocket } from './useSocket';
import { useNewest } from './useNewest';

const LIVE_EVENTS = ['orderStatusUpdated', 'orderUpdate', 'etaUpdated'];
const FINISHED = ['DELIVERED', 'CANCELLED'];

/**
 * One order, kept up to date. The server is asked again on every live message,
 * so messages that arrive late or in another order cannot show a wrong status.
 * Without a live connection it is asked every 15 seconds.
 */
export const useOrderTracking = (orderId) => {
  const { socket } = useSocket();
  const [state, setState] = useState({ order: null, error: '', missing: false });
  const [isLive, setIsLive] = useState(socket.connected);

  const newest = useNewest();
  const load = useCallback(async () => {
    const isNewest = newest();
    try {
      const order = await getOrderById(orderId);
      if (isNewest()) setState({ id: orderId, order, error: '', missing: false });
    } catch (error) {
      const missing = [400, 404].includes(error.response?.status);
      if (isNewest()) setState((old) => ({ id: orderId, order: old.id === orderId && !missing ? old.order : null, error: 'The latest update could not be loaded.', missing }));
    }
  }, [orderId, newest]);

  const finished = state.id === orderId && FINISHED.includes(state.order?.status);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const onMessage = (data) => { if ((data.orderId || data._id) === orderId) load(); };
    const onLine = () => { setIsLive(true); load(); };
    const offLine = () => setIsLive(false);
    const back = () => { if (document.visibilityState === 'visible') load(); };
    for (const event of LIVE_EVENTS) socket.on(event, onMessage);
    socket.on('connect', onLine);
    socket.on('disconnect', offLine);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearTimeout(first);
      for (const event of LIVE_EVENTS) socket.off(event, onMessage);
      socket.off('connect', onLine);
      socket.off('disconnect', offLine);
      document.removeEventListener('visibilitychange', back);
    };
  }, [socket, orderId, load]);

  // Also once a minute while live, in case a message was lost.
  useEffect(() => {
    if (finished) return undefined;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, isLive ? 60000 : 15000);
    return () => clearInterval(timer);
  }, [finished, isLive, load]);

  const current = state.id === orderId ? state : { order: null, error: '', missing: false };
  return { ...current, loading: !current.order && !current.error, isLive, finished, refresh: load };
};
