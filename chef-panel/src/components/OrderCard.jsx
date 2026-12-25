import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
    Clock,
    ChefHat,
    Info,
    Timer
} from 'lucide-react';
import { updateItemStatus } from '../services/api';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useOrderContext } from '../context/OrderContext';

// Orders from before order types existed say "dine-in" but were deliveries.
export const orderTypeLabel = (order) => {
    if (order.orderType === 'pickup') return 'Pickup';
    if (order.orderType === 'dine-in' && order.source === 'counter') return order.tableLabel ? `Table ${order.tableLabel}` : 'Dine-in';
    return 'Delivery';
};

const OrderCard = ({ order, onMainAction, actionText, isActionDisabled, isUpdating, children }) => {
    const [elapsed, setElapsed] = useState(0);
    const [busyItemId, setBusyItemId] = useState(null);
    const { refreshOrders } = useOrderContext();
    const priority = order.priority?.toLowerCase();
    const isDone = ['READY_FOR_DELIVERY', 'PACKED'].includes(order.status);

    useEffect(() => {
        const calculateElapsed = () => {
            const start = new Date(order.createdAt).getTime();
            const now = Date.now();
            setElapsed(Math.floor((now - start) / 60000));
        };
        calculateElapsed();
        const interval = setInterval(calculateElapsed, 10000);
        return () => clearInterval(interval);
    }, [order.createdAt]);

    const estimatedLimit = order.estimatedPrepTime || 20;
    const isDelayed = !isDone && elapsed > estimatedLimit;
    const isCloseToDelay = !isDone && elapsed > estimatedLimit * 0.75;

    const getStatusColor = () => {
        const status = order.status?.toUpperCase();
        if (status === 'READY_FOR_DELIVERY' || status === 'READY') return 'border-green-500/30 bg-green-500/5';
        if (isDelayed) return 'border-crimson/40 bg-crimson/5 shadow-[0_0_50px_rgba(220,38,38,0.1)]';
        if (isCloseToDelay) return 'border-gold/30 bg-gold/5';
        if (status === 'PREPARING') return 'border-blue-400/30 bg-blue-400/5';
        return 'border-white/10 bg-white/5';
    };

    const handleItemToggle = async (itemId, currentStatus) => {
        if (isUpdating || busyItemId) return; // prevent duplicate submits
        setBusyItemId(itemId);
        const nextStatus = currentStatus === 'ready' ? 'preparing' : 'ready';
        const loadingToast = toast.loading(`Updating item status...`);
        try {
            await updateItemStatus(order._id, itemId, nextStatus);
            toast.dismiss(loadingToast);
            toast.success(`Item marked as ${nextStatus.toUpperCase()} 👨‍🍳`);
            await refreshOrders();
        } catch (error) {
            toast.dismiss(loadingToast);
            toast.error(error.response?.data?.message || 'Failed to update item status ❌');
        } finally {
            setBusyItemId(null);
        }
    };

    return (
        <motion.div
            layout
            className={`glass rounded-[2rem] border overflow-hidden transition-all duration-500 group relative ${getStatusColor()}`}
        >
            {priority === 'vip' && (
                <div className="absolute top-0 inset-x-0 h-1 bg-gold shadow-[0_0_20px_rgba(212,175,55,1)]"></div>
            )}

            <div className="p-4 sm:p-7 space-y-5 sm:space-y-6 text-left min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <h3 className="text-xl sm:text-2xl font-black text-white tracking-tighter break-all">
                                #{order.orderNumber || order._id.slice(-6).toUpperCase()}
                            </h3>
                            {priority && priority !== 'normal' && (
                                <span className={`dx-badge ${priority === 'vip' ? 'dx-badge-gold' : 'dx-badge-error'}`}>
                                    {priority === 'vip' ? '★ VIP' : '⚠ Urgent'}
                                </span>
                            )}
                            <span className={`dx-badge ${isDelayed ? 'dx-badge-error' : isCloseToDelay ? 'dx-badge-warning' : 'dx-badge-info'}`}>
                                {isDelayed ? 'Delayed' : isCloseToDelay ? 'Due soon' : (order.status || '').replaceAll('_', ' ')}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted uppercase tracking-wide">
                                <Clock className="w-3.5 h-3.5" />
                                {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <div className="w-1 h-1 rounded-full bg-white/20"></div>
                            <span className="text-xs font-bold text-gold uppercase tracking-wide">{orderTypeLabel(order)}</span>
                        </div>
                    </div>

                    <div className={`flex flex-col items-end shrink-0 ${isDelayed ? 'text-crimson' : isCloseToDelay ? 'text-gold' : 'text-soft-white/40'}`}>
                        <div className="flex items-center gap-2 font-mono font-bold text-xl" aria-label={`Waiting ${elapsed} minutes`}>
                            <Timer className="w-4 h-4" aria-hidden="true" />
                            <span aria-hidden="true">{elapsed}m</span>
                        </div>
                        <span className="text-xs font-semibold text-muted uppercase tracking-wide text-right">Waiting time</span>
                    </div>
                </div>

                {order.specialInstructions && (
                    <div className="p-4 rounded-2xl bg-crimson/10 border border-crimson/20 flex items-start gap-3 ">
                        <div className="space-y-1 text-left min-w-0">
                            <p className="text-[11px] font-black text-crimson uppercase tracking-[0.15em]">Customer note: check for allergies</p>
                            <p className="text-sm font-bold text-white tracking-tight leading-relaxed italic break-words">"{order.specialInstructions}"</p>
                        </div>
                    </div>
                )}

                <div className="space-y-3 py-4 border-y border-white/5 font-sans">
                    {(order.orderItems || []).map((item, idx) => (
                        <div key={item._id || idx} className="flex items-center justify-between gap-2 sm:gap-3 group/item p-2 rounded-xl hover:bg-white/5 transition-all min-w-0">
                            <div className="flex gap-3 sm:gap-4 items-center min-w-0 flex-1">
                                <div className="hidden min-[420px]:block w-10 h-10 rounded-xl overflow-hidden border border-white/5 bg-charcoal shrink-0 grayscale group-hover/item:grayscale-0" aria-hidden="true">
                                    {item.image && <img src={item.image} alt="" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                                </div>
                                <div className="text-left min-w-0">
                                    <p className="font-bold text-white text-sm tracking-tight break-words">{item.name}</p>
                                    {item.notes && <p className="mt-1 px-2 py-1 rounded-lg bg-crimson/15 border border-crimson/30 text-sm font-bold text-white break-words">Note: {item.notes}</p>}
                                    <div className="flex flex-wrap gap-2 mt-1">
                                        <span className="text-gold font-black text-xs">x{item.qty}</span>
                                        {item.variantName && (
                                            <span className="text-[11px] text-gold/70 font-black uppercase tracking-wide break-words">
                                                {item.variantName}
                                            </span>
                                        )}
                                        {item.selectedOptions?.map((option, oi) => (
                                            <span key={oi} className="text-xs bg-white/5 text-soft-white px-1.5 py-0.5 rounded border border-white/10 break-words">{option.optionName}</span>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {!isDone && <button
                                type="button"
                                onClick={() => handleItemToggle(item._id, item.status)}
                                disabled={isUpdating || busyItemId === item._id || !item._id}
                                aria-pressed={item.status === 'ready'}
                                aria-label={`${item.name}: ${item.status === 'ready' ? 'ready, tap to mark preparing' : 'pending, tap to mark ready'}`}
                                className={`min-h-[52px] min-w-[76px] shrink-0 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide transition-all border disabled:opacity-50 ${item.status === 'ready'
                                        ? 'bg-green-500/20 text-green-500 border-green-500/20'
                                        : 'bg-white/5 text-soft-white/40 border-white/5 hover:border-gold/30 hover:text-gold'
                                    }`}
                            >
                                {busyItemId === item._id ? 'Saving…' : item.status === 'ready' ? '✓ Done' : 'Mark done'}
                            </button>}
                        </div>
                    ))}
                </div>

                {children && (
                    <div className="pt-2 pb-1">
                        {children}
                    </div>
                )}

                <div className="flex items-stretch gap-3 sm:gap-4">
                    {onMainAction && (
                        <button
                            type="button"
                            onClick={onMainAction}
                            disabled={isUpdating || isActionDisabled}
                            aria-busy={!!isUpdating}
                            className={`flex-1 min-w-0 relative font-black min-h-[56px] px-3 py-4 rounded-2xl disabled:opacity-60 flex items-center justify-center gap-3 transition-all shadow-lg group/btn  ${isActionDisabled
                                    ? 'bg-white/10 text-white/40 cursor-not-allowed border border-white/5'
                                    : actionText === 'Start Cooking' ? 'bg-gold text-charcoal hover:bg-gold/90 active:scale-95'
                                        : actionText === 'Mark as Ready' ? 'bg-orange-500 text-white hover:bg-orange-600 active:scale-95'
                                            : 'bg-green-500 text-white hover:bg-green-600 active:scale-95'
                                }`}
                        >
                            {isUpdating && <div className="absolute inset-0 bg-black/20 flex items-center justify-center rounded-2xl"><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div></div>}
                            <ChefHat className={`w-5 h-5 ${!isActionDisabled && 'group-hover/btn:rotate-12'} transition-transform`} />
                            <span className="text-sm tracking-[0.1em] uppercase text-center break-words">
                                {actionText}
                            </span>
                        </button>
                    )}

                    {/* Was a dead <button> with no handler; route exists in App.jsx */}
                    <Link
                        to={`/orders/${order._id}`}
                        aria-label={`View details for order ${order.orderNumber || order._id.slice(-6).toUpperCase()}`}
                        className="w-14 min-h-[56px] shrink-0 bg-white/5 border border-white/5 hover:border-gold/30 hover:bg-gold/10 text-gold flex items-center justify-center rounded-2xl transition-all shadow-lg active:scale-95"
                    >
                        <Info className="w-5 h-5" aria-hidden="true" />
                    </Link>
                </div>
            </div>
        </motion.div>
    );
};

export default OrderCard;
