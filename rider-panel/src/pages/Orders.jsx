import React, { useState, useMemo } from 'react';
import { 
    CheckCircle2, 
    ShoppingBag, 
    Navigation, 
    Route as RouteIcon,
    Zap,
    Map as MapIcon,
    LayoutList,
    MapPin,
    ExternalLink,
    Compass
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRider } from '../hooks/useRider';
import OrderCard from '../components/OrderCard';
import DeliveryMap from '../components/DeliveryMap';
import toast from 'react-hot-toast';
import ConfirmDialog from '../components/ConfirmDialog';

const Orders = () => {
    const { 
        myOrders,
        availableOrders,
        loading,
        error,
        refreshData,
        claim, 
        accept, 
        pickup, 
        arrive, 
        deliver,
        collect,
        batchToRoute,
        location,
        routeInfo
    } = useRider();
    
    const [actionLoading, setActionLoading] = useState(false);
    const [tab, setTab] = useState('new'); // 'new' | 'active' | 'history'
    const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
    const [collectedOrders, setCollectedOrders] = useState(new Set());
    const [confirmDeliverId, setConfirmDeliverId] = useState(null);

    const handleAction = async (orderId, type) => {
        if (actionLoading) return; // prevent duplicate submits
        if (type === 'deliver' && confirmDeliverId !== orderId) { setConfirmDeliverId(orderId); return; }
        // Step 1: COD Cash Collection (local only, no API call)
        if (type === 'collect') {
            setActionLoading(true);
            try {
                await collect(orderId);
                setCollectedOrders(prev => new Set([...prev, orderId]));
                toast.success(`Cash collected successfully! ✅`, {
                    duration: 3000,
                    style: { background: '#121212', color: '#D4AF37', border: '1px solid #D4AF37' }
                });
            } catch (error) {
                toast.error(error.response?.data?.message || `Collection failed ❌`);
            } finally {
                setActionLoading(false);
            }
            return;
        }

        setActionLoading(true);
        try {
            switch(type) {
                case 'claim': await claim(orderId); break;
                case 'batch': await batchToRoute(orderId); break;
                case 'accept': await accept(orderId); break;
                case 'pickup': await pickup(orderId); break;
                case 'arrive': await arrive(orderId); break;
                case 'deliver': {
                    const isCOD = collectedOrders.has(orderId);
                    await deliver(orderId, isCOD);
                    // Clean up collected set
                    setCollectedOrders(prev => {
                        const next = new Set(prev);
                        next.delete(orderId);
                        return next;
                    });
                    break;
                }
                default: throw new Error("Invalid action");
            }
            if (type === 'deliver') {
                toast.success('Successfully Delivered! 🎉', {
                    duration: 5000,
                    style: { background: 'var(--color-surface)', color: 'var(--color-success)', border: '1px solid var(--color-success)' }
                });
            } else {
                toast.success(`Action updated! ✅`);
            }
            if (['claim', 'batch', 'accept', 'pickup'].includes(type)) setTab('active');
        } catch (error) {
            toast.error(error.response?.data?.message || `Operation failed ❌`);
        } finally {
            setActionLoading(false);
            setConfirmDeliverId(null);
        }
    };

    const activeOrders = useMemo(() => {
        return myOrders.filter(o => !['DELIVERED', 'DELIVERY_FAILED'].includes(o.status));
    }, [myOrders]);

    const failedOrders = myOrders.filter(o => o.status === 'DELIVERY_FAILED');
    const completedOrders = myOrders.filter(o => o.status === 'DELIVERED');

    const navigableOrders = activeOrders.filter(
        (o) => Number.isFinite(o.shippingAddress?.lat) && Number.isFinite(o.shippingAddress?.lng)
    );
    const handleNavigateAll = () => {
        if (!location || navigableOrders.length === 0) return;

        const lastOrder = navigableOrders[navigableOrders.length - 1];
        const waypoints = navigableOrders
            .slice(0, -1)
            .map(o => `${o.shippingAddress.lat},${o.shippingAddress.lng}`)
            .join('|');

        const params = new URLSearchParams({
            api: '1',
            origin: `${location.lat},${location.lng}`,
            destination: `${lastOrder.shippingAddress.lat},${lastOrder.shippingAddress.lng}`,
            travelmode: 'driving',
        });
        if (waypoints) params.set('waypoints', waypoints);

        window.open(`https://www.google.com/maps/dir/?${params.toString()}`, '_blank', 'noopener,noreferrer');
    };

    if (loading) return (
        <div role="status" aria-label="Loading deliveries" className="space-y-6">
            <div className="dx-skeleton h-14 w-56 max-w-full" />
            <div className="dx-skeleton h-48" />
            <div className="dx-skeleton h-48" />
        </div>
    );

    if (error) return (
        <div className="dx-alert-error" role="alert">
            <ShoppingBag className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <div className="space-y-3">
                <p className="font-bold">Could not load deliveries.</p>
                <p className="text-sm text-muted">{error}</p>
                <button type="button" className="dx-btn dx-btn-primary" onClick={refreshData}>Retry</button>
            </div>
        </div>
    );

    return (
        <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-6 md:space-y-10 max-w-7xl mx-auto min-w-0"
        >
            <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div>
                    <h1 className="text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">
                        Deliveries
                    </h1>
                    <p className="text-muted text-sm mt-1">Ready, active and completed deliveries.</p>
                </div>

                <div className="flex bg-white/5 p-1.5 rounded-2xl border border-white/5 shadow-2xl" role="group" aria-label="Delivery lists">
                    {[
                        { id: 'new', label: 'Queue', icon: ShoppingBag },
                        { id: 'active', label: 'Active', icon: Navigation },
                        { id: 'history', label: 'History', icon: CheckCircle2 }
                    ].map((t) => (
                        <button
                            type="button"
                            key={t.id}
                            onClick={() => setTab(t.id)}
                            aria-pressed={tab === t.id}
                            className={`flex-1 min-w-0 min-h-[52px] px-2 md:px-5 py-2 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-all flex items-center justify-center gap-1.5 sm:gap-2 ${
                                tab === t.id ? 'bg-gold text-charcoal shadow-lg' : 'text-soft-white/40 hover:text-soft-white'
                            }`}
                        >
                            <t.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                            {t.label}
                        </button>
                    ))}
                </div>
            </header>

            {failedOrders.length > 0 && (
                <div role="status" className="dx-alert-error">
                    <p className="text-sm">Bring back to the restaurant: <strong>{failedOrders.map((o) => `#${o.orderNumber || o._id.slice(-6).toUpperCase()}`).join(', ')}</strong>. A manager decides what happens next.</p>
                </div>
            )}

            <AnimatePresence mode="wait">
                {tab === 'new' && (
                    <motion.div
                        key="new"
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="space-y-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-[10px] font-bold uppercase tracking-[0.15em] text-gold flex items-center gap-2">
                                <Zap className="w-4 h-4" /> Available Orders
                            </h2>
                            <span className="dx-badge">
                                {availableOrders.length} Ready Orders
                            </span>
                        </div>

                        <div className="grid grid-cols-1 gap-6">
                            {availableOrders.length === 0 ? (
                                <div className="py-14 sm:py-24 glass rounded-[2rem] sm:rounded-[2.5rem] border border-dashed border-white/10 flex flex-col items-center justify-center text-center px-6">
                                    <ShoppingBag className="w-16 h-16 text-white/5 mb-6" />
                                    <h3 className="text-xl font-serif text-soft-white uppercase tracking-widest">No Ready Orders</h3>
                                    <p className="text-sm text-muted mt-4">Waiting for the kitchen to dispatch an order.</p>
                                </div>
                            ) : (
                                availableOrders.map((order) => (
                                    <OrderCard 
                                        key={order._id}
                                        order={order}
                                        onAction={handleAction}
                                        actionLoading={actionLoading}
                                        isNearby={order.onRoute}
                                    />
                                ))
                            )}
                        </div>
                    </motion.div>
                )}

                {tab === 'active' && (
                    <motion.div
                        key="active"
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.02 }}
                        className="space-y-6"
                    >
                        {activeOrders.length > 0 && (
                            <div className="grid grid-cols-2 gap-3 sm:gap-6 mb-8">
                                <div className="glass p-4 sm:p-6 rounded-2xl border border-white/5 bg-gold/5 min-w-0 flex flex-col items-center text-center hover:border-gold/30 transition-all">
                                    <p className="text-[11px] font-bold text-gold uppercase tracking-wide mb-2">Total Route</p>
                                    <h4 className="text-2xl sm:text-3xl font-serif font-bold text-soft-white leading-none break-words">{routeInfo.totalDistance} <span className="text-sm font-sans text-muted">km</span></h4>
                                </div>
                                <div className="glass p-4 sm:p-6 rounded-2xl border border-white/5 min-w-0 flex flex-col items-center text-center hover:border-gold/30 transition-all">
                                    <p className="text-[11px] font-bold text-soft-white/40 uppercase tracking-wide mb-2">Stops Remaining</p>
                                    <h4 className="text-2xl sm:text-3xl font-serif font-bold text-soft-white leading-none break-words">{activeOrders.length} <span className="text-sm font-sans text-muted">stops</span></h4>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
                            <div className="flex items-center gap-4">
                                <h2 className="text-[10px] font-bold uppercase tracking-[0.15em] text-gold flex items-center gap-2">
                                    <RouteIcon className="w-4 h-4" /> Optimized Deployment
                                </h2>
                            </div>
                            
                            <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                                {activeOrders.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={handleNavigateAll}
                                        disabled={!location || navigableOrders.length === 0}
                                        aria-label="Open directions for all active stops (opens in new tab)"
                                        className="dx-btn dx-btn-primary flex-1 sm:flex-none min-h-[52px] px-4 text-sm disabled:opacity-50"
                                    >
                                        <Compass className="w-4 h-4" aria-hidden="true" />
                                        <span>Directions</span>
                                    </button>
                                )}
                                
                                <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
                                    <button
                                        type="button"
                                        onClick={() => setViewMode('list')}
                                        aria-pressed={viewMode === 'list'}
                                        aria-label="List view"
                                        className={`min-h-[52px] min-w-[52px] flex items-center justify-center rounded-lg transition-all ${viewMode === 'list' ? 'bg-gold text-charcoal shadow-lg' : 'text-muted hover:text-soft-white'}`}
                                    >
                                        <LayoutList className="w-5 h-5" aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setViewMode('map')}
                                        aria-pressed={viewMode === 'map'}
                                        aria-label="Map view"
                                        className={`min-h-[52px] min-w-[52px] flex items-center justify-center rounded-lg transition-all ml-1 ${viewMode === 'map' ? 'bg-gold text-charcoal shadow-lg' : 'text-muted hover:text-soft-white'}`}
                                    >
                                        <MapIcon className="w-5 h-5" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {activeOrders.length === 0 ? (
                            <div className="py-14 sm:py-24 glass rounded-[2rem] sm:rounded-[2.5rem] border border-dashed border-white/10 flex flex-col items-center justify-center text-center px-6">
                                <Navigation className="w-16 h-16 text-white/5 mb-6" />
                                <p className="text-sm font-bold text-soft-white">No active deliveries</p><p className="text-sm text-muted mt-2">Accept a ready order from the Queue tab to start.</p>
                            </div>
                        ) : (
                            <div className="space-y-8">
                                {viewMode === 'map' && (
                                    <div className="h-[340px] md:h-[380px] glass rounded-2xl overflow-hidden border border-white/5 shadow-lg relative p-1">
                                        <div className="w-full h-full rounded-xl overflow-hidden relative">
                                            <DeliveryMap riderLoc={location} activeOrders={activeOrders} />
                                        </div>
                                        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-[1000] pointer-events-none max-w-[calc(100%-6rem)]">
                                            <div className="glass p-2.5 sm:p-3 rounded-xl border border-gold/20 flex items-center gap-2.5 sm:gap-3 backdrop-blur-xl bg-charcoal/80">
                                                <div className="w-8 h-8 rounded-lg bg-gold text-charcoal flex items-center justify-center font-bold text-xs">
                                                    {activeOrders.length}
                                                </div>
                                                <div>
                                                    <p className="text-xs font-bold text-gold uppercase tracking-wide">Active route</p>
                                                    <p className="text-sm font-bold text-soft-white mt-0.5">{Number(routeInfo.totalDistance) > 0 ? `${routeInfo.totalDistance} km total` : 'Route distance not available'}</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 gap-8 relative">
                                    {activeOrders.map((order, idx) => (
                                        <div key={order._id} className="relative pl-10 sm:pl-12 min-w-0">
                                            {/* Step Indicator */}
                                            <div className="absolute left-0 top-0 bottom-0 flex flex-col items-center">
                                                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-[10px] shadow-xl z-10 border-2 ${
                                                    idx === 0 ? 'bg-gold text-charcoal border-white/20' : 'bg-white/5 text-white/30 border-white/5'
                                                }`}>
                                                    {idx + 1}
                                                </div>
                                                {idx < activeOrders.length - 1 && (
                                                    <div className="flex-1 w-0.5 bg-gradient-to-b from-white/10 to-transparent my-2" />
                                                )}
                                            </div>

                                            {idx === 0 && (
                                                <div className="absolute -top-3 left-12 sm:left-14 bg-green-500/20 text-green-500 text-[10px] font-bold px-2 py-1 rounded border border-green-500/30 uppercase tracking-wide">
                                                    Current Priority
                                                </div>
                                            )}

                                            <OrderCard 
                                                order={order}
                                                onAction={handleAction}
                                                actionLoading={actionLoading}
                                                cashCollected={order.codCollected || collectedOrders.has(order._id)}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}

                {tab === 'history' && (
                    <motion.div
                        key="history"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        className="space-y-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-[10px] font-bold uppercase tracking-[0.15em] text-soft-white/40 flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4" /> Delivery Logs
                            </h2>
                            <span className="dx-badge">
                                {completedOrders.length} Successful
                            </span>
                        </div>
                        <div className="grid grid-cols-1 gap-6">
                            {completedOrders.length === 0 ? (
                                <div className="py-14 sm:py-24 glass rounded-[2rem] sm:rounded-[2.5rem] border border-dashed border-white/10 flex flex-col items-center justify-center text-center px-6">
                                    <CheckCircle2 className="w-16 h-16 text-white/5 mb-6" />
                                    <p className="text-sm font-bold text-soft-white">No delivery history yet</p><p className="text-sm text-muted mt-2">Completed deliveries will appear here.</p>
                                </div>
                            ) : (
                                completedOrders.map((order) => (
                                    <div key={order._id} className="glass p-4 sm:p-6 rounded-[2rem] border border-white/5 flex flex-col gap-5 sm:gap-6 min-w-0 group hover:bg-white/[0.04] transition-all duration-500">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
                                                <div className="w-11 h-11 sm:w-14 sm:h-14 shrink-0 rounded-2xl bg-green-500/5 flex items-center justify-center border border-green-500/10">
                                                    <CheckCircle2 className="w-7 h-7 text-green-500" />
                                                </div>
                                                <div>
                                                    <h4 className="text-lg sm:text-xl font-bold text-soft-white uppercase tracking-tight break-words">
                                                        {order.user?.firstName} {order.user?.lastName}
                                                    </h4>
                                                    <p className="text-[11px] font-bold text-soft-white/40 uppercase tracking-wide mt-1 break-all">
                                                        ID: {order.orderNumber || order._id.slice(-6).toUpperCase()}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-xl sm:text-2xl font-serif font-bold text-gold">Rs. {order.totalPrice}</p>
                                                <p className="text-xs font-semibold text-muted mt-2">
                                                    {order.deliveredAt ? new Date(order.deliveredAt).toLocaleDateString() : 'Date not recorded'}
                                                </p>
                                            </div>
                                        </div>
                                        
                                        <div className="h-px bg-gradient-to-r from-transparent via-white/5 to-transparent w-full" />
                                        
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                                <MapPin className="w-4 h-4 text-white/20" />
                                                <p className="text-sm font-medium text-white/60 break-words min-w-0">
                                                    {order.shippingAddress?.area || 'Delivery Complete'}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/5">
                                                <Zap size={12} className="text-gold" />
                                                <span className="text-[11px] font-bold text-soft-white/40 uppercase tracking-wide">Delivery Complete</span>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
            <ConfirmDialog
                open={!!confirmDeliverId}
                title="Mark this order delivered?"
                message="This completes the delivery and cannot be undone. Make sure the customer has the order (and cash is collected for COD)."
                confirmLabel="Yes, delivered"
                busy={actionLoading}
                onConfirm={() => handleAction(confirmDeliverId, 'deliver')}
                onCancel={() => setConfirmDeliverId(null)}
            />
        </motion.div>
    );
};

export default Orders;


