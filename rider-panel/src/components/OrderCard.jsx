import {
    User,
    MapPin,
    Navigation,
    CheckCircle2,
    Truck,
    PackageCheck,
    Zap,
    Phone,
    Banknote
} from 'lucide-react';
import { motion } from 'framer-motion';
import FailedDelivery from './FailedDelivery';

const OrderCard = ({
    order,
    onAction,
    actionLoading,
    isNearby,
    cashCollected = order.codCollected,
    compact = false
}) => {
    if (!order || !order._id) return null;

    const hasDistance = Number.isFinite(parseFloat(order.distance));
    const getDistanceLabel = (dist) => {
        const d = parseFloat(dist);
        if (isNaN(d)) return { label: 'Distance not available', color: 'bg-white/5 text-muted border-white/10' };
        if (d < 2) return { label: 'Near', color: 'bg-green-500/10 text-green-500 border-green-500/20' };
        if (d < 5) return { label: 'Medium', color: 'bg-gold/10 text-gold border-gold/20' };
        return { label: 'Far', color: 'bg-crimson/10 text-crimson border-crimson/20' };
    };

    const distInfo = getDistanceLabel(order.distance);

    const getStatusBadge = () => {
        const s = order.status;
        if (['READY_FOR_DELIVERY', 'DISPATCHED'].includes(s)) return { label: 'Dispatch Ready', style: 'bg-gold/10 text-gold border-gold/20' };
        if (s === 'ASSIGNED') return { label: 'Assigned', style: 'bg-blue-400/10 text-blue-400 border-blue-400/20' };
        if (s === 'ACCEPTED') return { label: 'Accepted', style: 'bg-indigo-400/10 text-indigo-400 border-indigo-400/20' };
        if (s === 'PICKED_UP') return { label: 'Out for Delivery', style: 'bg-orange-400/10 text-orange-400 border-orange-400/20' };
        if (s === 'ARRIVED') return { label: 'Arrived', style: 'bg-purple-400/10 text-purple-400 border-purple-400/20' };
        if (s === 'DELIVERY_FAILED') return { label: 'Not delivered', style: 'bg-crimson/10 text-crimson border-crimson/20' };
        if (s === 'DELIVERED') return { label: 'Delivered', style: 'bg-green-500/10 text-green-500 border-green-500/20' };
        return { label: s, style: 'bg-white/5 text-white/40 border-white/10' };
    };

    const getMainAction = () => {
        switch (order.status) {
            case 'READY_FOR_DELIVERY':
            case 'DISPATCHED':
                return {
                    label: isNearby ? 'Accept Nearby Order' : 'Accept Order',
                    icon: <PackageCheck className="w-4 h-4" />,
                    type: isNearby ? 'batch' : 'claim'
                };
            case 'ASSIGNED':
                return {
                    label: 'Accept Assignment',
                    icon: <CheckCircle2 className="w-4 h-4" />,
                    type: 'accept'
                };
            case 'ACCEPTED':
                return {
                    label: 'Picked Up — Start Delivery',
                    icon: <Truck className="w-4 h-4" />,
                    type: 'pickup'
                };
            case 'PICKED_UP':
                return {
                    label: 'I Have Arrived',
                    icon: <Navigation className="w-4 h-4" />,
                    type: 'arrive'
                };
            case 'ARRIVED': {
                const isCOD = order.paymentMethod?.toLowerCase() === 'cod';
                if (isCOD && !cashCollected) {
                    return {
                        label: `Collect Rs. ${order.totalPrice}`,
                        icon: <Banknote className="w-4 h-4" />,
                        type: 'collect'
                    };
                }
                return {
                    label: 'Mark Delivered',
                    icon: <CheckCircle2 className="w-4 h-4" />,
                    type: 'deliver'
                };
            }
            default:
                return null;
        }
    };

    const action = getMainAction();
    const statusBadge = getStatusBadge();

    if (compact) {
        return (
            <motion.div
                layout
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="glass rounded-[1.5rem] border border-white/5 p-4 flex flex-col gap-3 relative overflow-hidden hover:border-gold/30 transition-all duration-500 group"
            >
                {/* Compact Header: Area & Distance */}
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-gold/10 flex items-center justify-center border border-gold/20 shrink-0">
                            <MapPin className="w-4 h-4 text-gold" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-soft-white leading-tight break-words">
                                {order.shippingAddress?.area || 'Area not provided'}
                            </p>
                            <p className="text-xs font-semibold text-muted">{hasDistance ? `${distInfo.label} • ${order.distance} km away` : distInfo.label}</p>
                        </div>
                    </div>
                    <div className="text-right shrink-0">
                        <p className="text-base font-bold text-soft-white">Rs. {order.totalPrice}</p>
                    </div>
                </div>

                {/* Footer: Status & Action */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
                    <span className={`dx-badge ${statusBadge.style}`}>
                        Status: {statusBadge.label}
                    </span>
                    <button
                        type="button"
                        onClick={() => action && onAction(order._id, action.type)}
                        disabled={actionLoading || !action}
                        aria-busy={!!actionLoading}
                        className="bg-gold hover:bg-yellow-400 text-charcoal w-full sm:w-auto min-h-[52px] px-4 py-2 rounded-lg flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 text-xs font-black uppercase tracking-wide shadow-lg shadow-gold/10"
                    >
                        {actionLoading ? (
                            <span>Saving…</span>
                        ) : action ? (
                            <>
                                {action.icon}
                                <span>{action.label}</span>
                            </>
                        ) : (
                            <span>No action needed</span>
                        )}
                    </button>
                </div>
            </motion.div>
        );
    }

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass rounded-2xl border border-white/5 p-4 md:p-5 flex flex-col gap-4 relative overflow-hidden hover:border-gold/30 transition-all duration-500 group"
        >
            {/* Top Bar — Badges */}
            <div className="flex flex-wrap items-center gap-2">
                <span className={`dx-badge ${statusBadge.style}`}>
                    Status: {statusBadge.label}
                </span>
                <span className={`dx-badge ${distInfo.color}`}>
                    {hasDistance ? `${order.distance} km away` : 'Distance not available'}
                </span>
                <span className={`px-2.5 py-1.5 rounded-md text-[11px] font-black uppercase tracking-wide border border-white/10 bg-white/5 text-soft-white/60 sm:ml-auto max-w-full text-center`}>
                    {order.paymentMethod?.toLowerCase() === 'cod' ? (cashCollected ? 'Cash collected' : 'Cash on delivery') : (order.isPaid ? 'Paid online' : 'Prepaid')}
                </span>
            </div>

            {/* Middle Section — Info Grid */}
            <div className="flex flex-col gap-4 pt-1">
                <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-gold/10 flex items-center justify-center border border-gold/20 shrink-0">
                            <User className="w-5 h-5 text-gold" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-lg sm:text-xl font-bold text-soft-white tracking-tight leading-tight break-words">
                                {[order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Customer'}
                            </h3>
                        </div>
                    </div>
                    <div className="text-right mt-1 sm:mt-0 shrink-0">
                        <p className="text-lg sm:text-xl font-bold text-soft-white">Rs. {order.totalPrice}</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/[0.02] p-3 rounded-xl border border-white/5">
                    {/* Address */}
                    <div className="flex items-start gap-3">
                        <MapPin className="w-4 h-4 text-soft-white/60 shrink-0 mt-1" />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-soft-white leading-tight break-words">
                                {[order.shippingAddress?.address, order.shippingAddress?.landmark].filter(Boolean).join(', ') || 'Address not provided'}
                            </p>
                            {order.shippingAddress?.area && (
                                <p className="text-[11px] font-bold text-soft-white/60 mt-1 uppercase tracking-wide break-words">{order.shippingAddress.area}</p>
                            )}
                        </div>
                    </div>

                    {/* Contact */}
                    <div className="flex flex-wrap items-start gap-3 sm:border-l sm:border-white/5 sm:pl-4 min-w-0">
                        <Phone className="w-4 h-4 text-soft-white/60 shrink-0 mt-1" />
                        <div className="flex-1 min-w-[8rem]">
                            <p className="text-base font-bold text-soft-white tracking-wide break-all">{order.shippingAddress?.phoneNumber || 'Phone not provided'}</p>
                        </div>
                        {order.shippingAddress?.phoneNumber && (
                        <div className="flex items-center gap-2 shrink-0">
                            <a
                                href={`tel:${order.shippingAddress?.phoneNumber?.replace(/[^0-9+]/g, '')}`}
                                aria-label={`Call customer at ${order.shippingAddress?.phoneNumber || 'unknown number'}`}
                                className="min-w-[48px] min-h-[48px] rounded-lg bg-white/5 text-soft-white/80 flex items-center justify-center border border-white/10 hover:bg-white/10 hover:text-white transition-all active:scale-95"
                            >
                                <Phone className="w-5 h-5" aria-hidden="true" />
                            </a>
                            <a
                                href={`https://wa.me/${order.shippingAddress?.phoneNumber?.replace(/[^0-9]/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Message customer on WhatsApp (opens in new tab)"
                                className="min-w-[48px] min-h-[48px] rounded-lg bg-success/10 text-success flex items-center justify-center border border-success/20 hover:bg-success hover:text-charcoal transition-all active:scale-95"
                            >
                                <Zap className="w-5 h-5" aria-hidden="true" />
                            </a>
                        </div>
                        )}
                    </div>
                </div>

                {/* COD Warning */}
                {order.status === 'ARRIVED' && (order.paymentMethod?.toLowerCase() === 'cod') && (
                    <div className={`p-3 rounded-xl flex items-center gap-3 border ${cashCollected ? 'glass border-green-500/20' : 'glass-gold border-gold/20'}`}>
                        {cashCollected ? <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" /> : <Banknote className="w-5 h-5 text-gold shrink-0" />}
                        <div>
                            <p className={`text-sm font-bold tracking-wide break-words ${cashCollected ? 'text-green-500' : 'text-gold'}`}>
                                {cashCollected ? `Rs. ${order.totalPrice} Collected` : `Collect Cash: Rs. ${order.totalPrice}`}
                            </p>
                        </div>
                    </div>
                )}

                {/* Bottom Section — Compact Action Buttons */}
                {action && (
                    <div className="pt-3 flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end sm:items-center gap-3 border-t border-white/5 mt-1">
                        {['PICKED_UP', 'ARRIVED'].includes(order.status) && (
                            <button
                                type="button"
                                aria-label="Open directions to customer (opens in new tab)"
                                disabled={!order.shippingAddress?.address && !(order.shippingAddress?.lat && order.shippingAddress?.lng)}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const lat = order.shippingAddress?.lat;
                                    const lng = order.shippingAddress?.lng;
                                    const destination = (lat && lng) ? `${lat},${lng}` : encodeURIComponent(order.shippingAddress?.address || '');
                                    if (destination) {
                                        window.open(`https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`, '_blank', 'noopener,noreferrer');
                                    }
                                }}
                                className="dx-btn dx-btn-ghost w-full sm:w-auto min-h-[52px] px-4 text-sm disabled:opacity-50"
                            >
                                <Navigation className="w-4 h-4" aria-hidden="true" /> Directions
                            </button>
                        )}
                        {!cashCollected && <FailedDelivery order={order} />}
                        <button
                            type="button"
                            onClick={() => onAction(order._id, action.type)}
                            disabled={actionLoading}
                            aria-busy={!!actionLoading}
                            className="btn-gold w-full sm:w-auto min-h-[56px] px-5 py-2 flex items-center justify-center gap-2 relative overflow-hidden group/btn text-xs shadow-none disabled:opacity-60"
                        >
                            {actionLoading ? (
                                <span className="relative z-10">Saving…</span>
                            ) : (
                                <>
                                    {action.icon}
                                    <span className="relative z-10 uppercase tracking-widest">{action.label}</span>
                                </>
                            )}
                        </button>
                    </div>
                )}
            </div>
        </motion.div>
    );
};

export default OrderCard;
