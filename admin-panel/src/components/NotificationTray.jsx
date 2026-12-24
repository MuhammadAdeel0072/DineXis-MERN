import React, { useState, useEffect } from 'react';
import { Bell, Package, AlertTriangle, CheckCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { socket } from '../services/api';
import toast from 'react-hot-toast';

const NotificationTray = () => {
  // Guarded reads: corrupt/legacy localStorage must never crash the layout.
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('admin_notifications') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [unreadCount, setUnreadCount] = useState(() => {
    const saved = parseInt(localStorage.getItem('admin_unread_count') || '0', 10);
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  });
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('admin_notifications', JSON.stringify(notifications));
    localStorage.setItem('admin_unread_count', unreadCount.toString());
  }, [notifications, unreadCount]);

  const processedOrders = React.useRef(new Set());

  useEffect(() => {
    // Listen for real-time events from server
    const handleNewOrder = (order) => {
      if (!order || !order.orderNumber) return;
      if (processedOrders.current.has(order.orderNumber)) return;
      processedOrders.current.add(order.orderNumber);

      const customerName = order.shippingAddress?.fullName || 'Valued Customer';
      
      // Immediate Toast Notification
      toast.success(`New order received from ${customerName}!`, {
        icon: '🛎️',
        duration: 5000,
      });

      const newNotif = {
        id: Date.now(),
        type: 'order',
        title: 'New Order Received',
        message: `Order #${order.orderNumber} from ${customerName} is waiting to be prepared.`,
        priority: 'high',
        icon: 'Package',
        color: 'text-gold'
      };
      
      setNotifications(prev => [newNotif, ...prev].slice(0, 10));
      setUnreadCount(prev => prev + 1);
    };

    socket.on('NEW_ORDER', handleNewOrder);
    socket.on('newOrder', handleNewOrder);

    const handleInventoryAlert = (alert) => {
      const newNotif = {
        id: Date.now(),
        type: 'inventory',
        title: 'Low stock warning',
        message: `${alert.name} is running low: ${alert.currentStock} left.`,
        priority: 'urgent',
        icon: 'AlertTriangle',
        color: 'text-crimson'
      };
      setNotifications(prev => [newNotif, ...prev].slice(0, 10));
      setUnreadCount(prev => prev + 1);
    };
    socket.on('inventoryAlert', handleInventoryAlert);

    return () => {
      socket.off('NEW_ORDER', handleNewOrder);
      socket.off('newOrder', handleNewOrder);
      socket.off('inventoryAlert', handleInventoryAlert);
    };
  }, []);

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      setUnreadCount(0); // Clear badge count when opening
    }
  };

  // Esc closes the tray, matching the mobile navigation behaviour.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => { if (e.key === 'Escape') setIsOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const removeNotification = (id) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-controls="admin-notifications"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        className="relative dx-touch inline-flex items-center justify-center p-2.5 rounded-xl bg-white/5 border border-white/10 hover:border-gold/30 hover:bg-gold/5 transition-all group"
      >
        <Bell className={`w-5 h-5 transition-transform ${unreadCount > 0 ? 'text-gold fill-gold/10' : 'text-soft-white/40'}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-crimson rounded-full border-2 border-[#121418] flex items-center justify-center text-[10px] font-black text-white shadow-lg animate-in zoom-in duration-300">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 z-[100]"
            />
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              id="admin-notifications"
              role="region"
              aria-label="Notifications"
              className="fixed left-4 right-4 top-[calc(5.5rem+env(safe-area-inset-top))] max-h-[calc(100dvh-6.5rem-env(safe-area-inset-top))] flex flex-col sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-4 sm:w-[min(24rem,calc(100vw-2rem))] sm:max-h-[calc(100dvh-7rem)] bg-[#121418] border border-white/10 shadow-[0_40px_80px_rgba(0,0,0,0.9)] rounded-2xl overflow-hidden z-[110] transition-all"
            >
              <div className="p-4 sm:p-5 shrink-0 border-b border-white/5 flex items-center justify-between gap-3 bg-gold/5">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-gold animate-pulse" />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gold">Notifications</h3>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-gold/10 text-gold rounded-full">{notifications.length} shown</span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain sm:max-h-96">
                {notifications.length === 0 ? (
                  <div className="p-8 sm:p-12 text-center space-y-3">
                    <div className="w-14 h-14 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5">
                      <CheckCircle className="w-6 h-6 text-muted" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-bold text-soft-white">No notifications yet</p>
                    <p className="text-xs text-muted">New orders and low-stock warnings will appear here.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {notifications.map((notif) => {
                      const IconComponent = { Package, AlertTriangle }[notif.icon] || Bell;
                      return (
                      <div key={notif.id} className="p-4 hover:bg-white/[0.02] transition-colors relative group">
                        <div className="flex gap-4">
                          <div className={`mt-1 p-2 shrink-0 rounded-lg bg-[#1a1d23] border border-white/5 ${notif.color}`}>
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <h4 className="text-[11px] font-bold text-soft-white">{notif.title}</h4>
                            <p className="text-xs text-muted leading-relaxed font-medium break-words">{notif.message}</p>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              removeNotification(notif.id);
                            }}
                            aria-label={`Dismiss notification: ${notif.title}`}
                            type="button"
                            className="btn-close-gold shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )})}
                  </div>
                )}
              </div>

              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Clear all notifications? This cannot be undone.')) {
                      setNotifications([]);
                      setUnreadCount(0);
                    }
                  }}
                  className="w-full shrink-0 min-h-[44px] py-4 px-4 text-xs font-black uppercase tracking-[0.2em] text-muted hover:text-crimson hover:bg-crimson/5 border-t border-white/5 transition-all text-center break-words"
                >
                  Clear all notifications
                </button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default NotificationTray;
