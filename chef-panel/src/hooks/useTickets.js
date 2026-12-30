import { useState } from 'react';
import toast from 'react-hot-toast';
import { dispatchOrder, markOrderReady, startCookingOrder, updateItemStatus } from '../services/api';
import { nameOf } from '../utils/orderText';
import { useOrderContext } from './useOrderContext';

/** What the kitchen does with an order. One thing at a time, so a double tap does nothing. */
export const useTickets = () => {
  const { refreshOrders } = useOrderContext();
  const [busy, setBusy] = useState(null); // the order, or the dish

  const run = async (id, work, done, failed) => {
    if (busy) return false;
    setBusy(id);
    try {
      const answer = await work();
      const text = typeof done === 'function' ? done(answer) : done;
      if (text) toast.success(text);
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || failed);
      return false;
    } finally {
      await refreshOrders();
      setBusy(null);
    }
  };

  return {
    busy,
    start: (order) => run(order._id, () => startCookingOrder(order._id), `Cooking ${nameOf(order)}`, 'Cooking could not be started. Please try again.'),
    ready: (order) => run(order._id, () => markOrderReady(order._id), `${nameOf(order)} is ready`, 'The order could not be marked ready. Please try again.'),
    offer: (order, note) => run(order._id, () => dispatchOrder(order._id, note), 'Riders can now take this order', 'The order could not be offered. Please try again.'),
    tick: (order, item) => run(
      item._id,
      () => updateItemStatus(order._id, item._id, item.status === 'ready' ? 'preparing' : 'ready'),
      (saved) => (saved?.status === 'READY_FOR_DELIVERY' ? `${nameOf(order)} is ready` : ''), // the last dish finishes the order
      'The dish could not be saved. Please try again.',
    ),
  };
};
