import { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Bell, ShoppingBag, CheckCircle, AlertTriangle, Trash2, Clock } from "lucide-react";
import { useAlertContext } from "../hooks/useAlertContext";
import ConfirmDialog from "../components/ConfirmDialog";

const Alerts = () => {
    const { alerts, markRead, clearAll } = useAlertContext();
    const [confirmClear, setConfirmClear] = useState(false);
    const unreadCount = alerts.filter((a) => !a.read).length;

    const getIcon = (type, priority) => {
        if (priority === 'urgent' || priority === 'vip') return <AlertTriangle className="text-error" aria-hidden="true" />;
        if (type === 'new-order') return <ShoppingBag className="text-gold" aria-hidden="true" />;
        if (type === 'status-update') return <CheckCircle className="text-success" aria-hidden="true" />;
        return <Bell className="text-muted" aria-hidden="true" />;
    };

    const handleClearAll = () => {
        clearAll();
        setConfirmClear(false);
        toast.success("All alerts cleared.");
    };

    return (
        <div className="space-y-6 sm:space-y-8 max-w-4xl mx-auto min-w-0">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-3xl sm:text-4xl font-serif font-black mb-1 tracking-tighter">
                        Kitchen <span className="text-gold">alerts</span>
                    </h1>
                    <p className="text-muted text-sm">
                        New orders and urgent updates for the kitchen.
                        {alerts.length > 0 && (
                            <> {unreadCount === 0 ? "All alerts are read." : `${unreadCount} unread.`}</>
                        )}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    disabled={alerts.length === 0}
                    className="dx-btn dx-btn-ghost shrink-0 w-full sm:w-auto min-h-[52px]"
                >
                    <Trash2 className="w-4 h-4" aria-hidden="true" /> Clear all alerts
                </button>
            </header>

            {alerts.length === 0 ? (
                <div className="dx-empty">
                    <Bell className="w-12 h-12 text-gold/50 mx-auto mb-4" aria-hidden="true" />
                    <h2 className="text-xl font-serif text-soft-white mb-2">No alerts yet</h2>
                    <p className="text-sm text-muted max-w-md mx-auto">
                        When a new order or urgent update arrives, it will appear here.
                    </p>
                    <Link to="/orders" className="dx-btn dx-btn-primary mt-6">Go to orders queue</Link>
                </div>
            ) : (
                <ul className="space-y-4" aria-label="Kitchen alerts">
                    {alerts.map((alert) => {
                        const urgent = alert.priority === 'urgent' || alert.priority === 'vip';
                        const title = alert.type === 'new-order' ? 'New order' : (alert.title || 'Kitchen alert');
                        const when = alert.timestamp ? new Date(alert.timestamp) : null;
                        return (
                            <li
                                key={alert.id}
                                className={`dx-card flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 ${
                                    alert.read ? 'opacity-70' : 'border-gold/30'
                                } ${urgent && !alert.read ? 'border-error/50' : ''}`}
                            >
                                <div className="flex items-start gap-4 min-w-0 flex-1">
                                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-white/10 ${alert.read ? 'bg-white/5' : 'bg-gold/10'}`}>
                                        {getIcon(alert.type, alert.priority)}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <h2 className="font-bold text-lg tracking-tight text-soft-white break-words">{title}</h2>
                                            {alert.priority === 'vip' && <span className="dx-badge dx-badge-gold">VIP</span>}
                                            {alert.priority === 'urgent' && <span className="dx-badge dx-badge-error">Urgent</span>}
                                            <span className={`dx-badge ${alert.read ? '' : 'dx-badge-warning'}`}>
                                                {alert.read ? 'Read' : 'Unread'}
                                            </span>
                                        </div>
                                        <p className="text-sm text-muted break-words">{alert.message}</p>
                                        {when && !Number.isNaN(when.getTime()) && (
                                            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted mt-2">
                                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                                <time dateTime={when.toISOString()}>
                                                    {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </time>
                                            </p>
                                        )}
                                    </div>
                                </div>
                                {!alert.read && (
                                    <button
                                        type="button"
                                        onClick={() => markRead(alert.id)}
                                        aria-label={`Mark alert "${title}" as read`}
                                        className="dx-btn dx-btn-ghost shrink-0 w-full sm:w-auto"
                                    >
                                        <CheckCircle className="w-4 h-4" aria-hidden="true" /> Mark as read
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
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

export default Alerts;
