import { useEffect, useRef, useState } from 'react';
import { Bell, Boxes, CircleCheck, ShoppingBag, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { socket } from '../services/api';
import { Item } from './ui';

// Corrupt or old saved values must never stop the page.
const savedList = () => {
  try { const list = JSON.parse(localStorage.getItem('admin_notifications') || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
};
const savedCount = () => { const n = parseInt(localStorage.getItem('admin_unread_count') || '0', 10); return n > 0 ? n : 0; };

/** New orders and low stock, kept on this device. */
const NotificationTray = () => {
  const [list, setList] = useState(savedList);
  const [unread, setUnread] = useState(savedCount);
  const [open, setOpen] = useState(false);
  const seen = useRef(new Set());
  const box = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    localStorage.setItem('admin_notifications', JSON.stringify(list));
    localStorage.setItem('admin_unread_count', String(unread));
  }, [list, unread]);

  useEffect(() => {
    const add = (note) => { setList((old) => [{ id: `${Date.now()}-${Math.random()}`, ...note }, ...old].slice(0, 10)); setUnread((n) => n + 1); };
    const onOrder = (order) => {
      if (!order?.orderNumber || seen.current.has(order.orderNumber)) return;
      seen.current.add(order.orderNumber);
      const name = order.shippingAddress?.fullName || 'a guest';
      toast.success(`New order from ${name}`, { duration: 5000 });
      add({ type: 'order', title: 'New order', message: `Order #${order.orderNumber} from ${name} is waiting for the kitchen.` });
    };
    const onStock = (alert) => add({ type: 'inventory', title: 'Low stock', message: `${alert.name} is running low: ${alert.currentStock} left.` });
    socket.on('NEW_ORDER', onOrder); socket.on('newOrder', onOrder); socket.on('inventoryAlert', onStock);
    return () => { socket.off('NEW_ORDER', onOrder); socket.off('newOrder', onOrder); socket.off('inventoryAlert', onStock); };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const onPress = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onPress);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPress); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" onClick={() => { setOpen(!open); if (!open) setUnread(0); }} aria-expanded={open} aria-controls="admin-notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className="dx-round">
        <Bell className="w-5 h-5" aria-hidden="true" />{unread > 0 && <span aria-hidden="true" className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-brand" />}
      </button>
      {open && (
        <div id="admin-notifications" role="region" aria-label="Notifications" className="dx-rise max-md:fixed max-md:inset-x-4 max-md:top-20 md:absolute md:right-0 md:top-full md:mt-2 md:w-[380px] z-50 dx-card shadow-float max-h-[70dvh] flex flex-col p-4">
          <div className="flex items-center justify-between gap-3 pb-1"><h2 className="dx-h3">Notifications</h2>{list.length > 0 && <button type="button" onClick={() => { setList([]); setUnread(0); }} className="dx-link !text-sm">Clear all</button>}</div>
          {list.length ? <ul className="divide-y divide-line overflow-y-auto overscroll-contain">{list.map((n) => (
            <li key={n.id}><Item className="!flex-nowrap" icon={n.type === 'inventory' ? Boxes : ShoppingBag} tone={n.type === 'inventory' ? 'warning' : 'brand'} title={n.title} end={<button type="button" onClick={() => setList((old) => old.filter((x) => x.id !== n.id))} aria-label={`Remove: ${n.message}`} className="w-11 h-11 shrink-0 rounded-full inline-flex items-center justify-center text-soft hover:bg-tint"><X className="w-4 h-4" aria-hidden="true" /></button>}>{n.message}</Item></li>
          ))}</ul> : <div className="text-center py-8"><CircleCheck className="w-8 h-8 mx-auto text-ok" aria-hidden="true" /><p className="font-semibold mt-3">Nothing new</p><p className="text-sm text-soft mt-1">New orders and low stock appear here.</p></div>}
        </div>
      )}
    </div>
  );
};

export default NotificationTray;
