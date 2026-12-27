import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bell, Package, AlertTriangle, CheckCircle, X, Check } from 'lucide-react';
import { useAlertContext } from '../hooks/useAlertContext';
import ConfirmDialog from './ConfirmDialog';

const NotificationTray = ({ idSuffix = '' }) => {
  const { alerts, markRead, clearAll } = useAlertContext();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const toggleRef = useRef(null);

  const unreadCount = alerts.filter((a) => !a.read).length;

  // Opening the tray no longer marks everything read — unread state is
  // information the chef may still need. Each alert is marked explicitly.
  const close = () => {
    setIsOpen(false);
    toggleRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleClearAll = () => {
    clearAll();
    setConfirmClear(false);
    setIsOpen(false);
    toast.success('All alerts cleared.');
  };

  return (
    <div className="relative">
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-controls={`chef-notification-tray${idSuffix}`}
        aria-label={unreadCount > 0 ? `Kitchen alerts, ${unreadCount} unread` : 'Kitchen alerts, none unread'}
        className="relative min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl bg-white/5 border border-white/10 hover:border-gold/30 hover:bg-gold/5 transition-all"
      >
        <Bell className={`w-5 h-5 ${unreadCount > 0 ? 'text-gold' : 'text-muted'}`} aria-hidden="true" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 bg-crimson rounded-full border-2 border-charcoal flex items-center justify-center text-[10px] font-black text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-[100]" onClick={close} aria-hidden="true" />
          <div
            id={`chef-notification-tray${idSuffix}`}
            role="region"
            aria-label="Kitchen alerts"
            className="absolute right-0 mt-3 w-[min(24rem,calc(100vw-2rem))] max-h-[calc(100dvh-6rem)] flex flex-col bg-charcoal border border-white/10 shadow-[0_40px_80px_rgba(0,0,0,0.9)] rounded-2xl overflow-hidden z-[110]"
          >
            <div className="p-4 border-b border-white/5 flex flex-wrap items-center justify-between gap-3 bg-gold/5 shrink-0">
              <h2 className="text-sm font-black uppercase tracking-[0.15em] text-gold">Kitchen alerts</h2>
              <div className="flex items-center gap-2">
                <span className="dx-badge dx-badge-gold">
                  {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
                </span>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close alerts"
                  className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-muted hover:text-soft-white hover:bg-white/5"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {alerts.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <CheckCircle className="w-10 h-10 text-muted mx-auto" aria-hidden="true" />
                  <p className="text-sm font-bold text-soft-white">No alerts yet</p>
                  <p className="text-sm text-muted">New orders and urgent updates will appear here.</p>
                </div>
              ) : (
                <ul className="divide-y divide-white/5" aria-label="Alerts list">
                  {alerts.map((notif) => {
                    const urgent = notif.type === 'priority' || notif.priority === 'urgent' || notif.priority === 'vip';
                    const IconComponent = urgent ? AlertTriangle : Package;
                    const when = notif.timestamp ? new Date(notif.timestamp) : null;
                    return (
                      <li key={notif.id} className={`p-4 ${!notif.read ? 'bg-gold/[0.04]' : ''}`}>
                        <div className="flex gap-3 min-w-0">
                          <div className={`mt-0.5 p-2 rounded-lg bg-surface border border-white/5 shrink-0 h-fit ${urgent ? 'text-error' : 'text-gold'}`}>
                            <IconComponent className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-soft-white break-words">
                              {notif.type === 'new-order' ? 'New order' : (notif.title || 'Kitchen alert')}
                              {!notif.read && <span className="dx-badge dx-badge-warning ml-2">Unread</span>}
                            </p>
                            <p className="text-sm text-muted break-words mt-0.5">{notif.message}</p>
                            {when && !Number.isNaN(when.getTime()) && (
                              <p className="text-xs text-muted mt-1">
                                <time dateTime={when.toISOString()}>
                                  {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </time>
                              </p>
                            )}
                          </div>
                          {!notif.read ? (
                            <button
                              type="button"
                              onClick={() => markRead(notif.id)}
                              aria-label={`Mark alert "${notif.title || 'Kitchen alert'}" as read`}
                              className="min-h-[48px] min-w-[48px] shrink-0 flex items-center justify-center rounded-xl text-muted hover:text-gold hover:bg-white/5"
                            >
                              <Check className="w-5 h-5" aria-hidden="true" />
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-muted shrink-0 pt-3">Read</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="border-t border-white/5 p-3 flex flex-wrap gap-2 shrink-0">
              <Link to="/alerts" onClick={() => setIsOpen(false)} className="dx-btn dx-btn-ghost flex-1">
                View all alerts
              </Link>
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="dx-btn dx-btn-ghost flex-1"
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear all alerts?"
        message={`This removes all ${alerts.length} alert${alerts.length === 1 ? '' : 's'} from this screen. Orders themselves are not changed.`}
        confirmLabel="Yes, clear all"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};

export default NotificationTray;
