import React, { useState } from 'react';
import {
    LayoutDashboard,
    ShoppingBag,
    CheckCircle,
    AlertCircle,
    Zap,
    PlusCircle,
    Target,
    Trophy
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRider } from '../hooks/useRider';
import OrderCard from '../components/OrderCard';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import ConfirmDialog from '../components/ConfirmDialog';

import { BrandLogo } from '../components/BrandingUtils';

const Dashboard = () => {
    const { t } = useTranslation();
    const {
        availableOrders,
        myOrders,
        stats,
        loading,
        error,
        refreshData,
        claim,
        accept,
        pickup,
        arrive,
        collect,
        deliver,
        batchToRoute,
        routeInfo
    } = useRider();

    const [loadingOrders, setLoadingOrders] = useState({});
    const [confirmDeliverId, setConfirmDeliverId] = useState(null);

    // Filter active missions for the dashboard
    const activeOrders = myOrders.filter(o => ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'].includes(o.status));

    const handleAction = async (orderId, type) => {
        if (loadingOrders[orderId]) return; // prevent duplicate submits
        if (type === 'deliver' && confirmDeliverId !== orderId) { setConfirmDeliverId(orderId); return; }
        setLoadingOrders(prev => ({ ...prev, [orderId]: true }));
        const loadingToast = toast.loading(`Processing: ${type.toUpperCase()}...`);
        try {
            switch (type) {
                case 'claim': await claim(orderId); break;
                case 'batch': await batchToRoute(orderId); break;
                case 'accept': await accept(orderId); break;
                case 'pickup': await pickup(orderId); break;
                case 'arrive': await arrive(orderId); break;
                case 'collect': await collect(orderId); break;
                case 'deliver': await deliver(orderId); break;
                default: throw new Error("Invalid protocol type");
            }
            toast.dismiss(loadingToast);
            toast.success(`Action ${type.toUpperCase()} complete! ✅`);
        } catch (error) {
            toast.dismiss(loadingToast);
            toast.error(error.response?.data?.message || `Action failed: ${type.toUpperCase()} ❌`);
        } finally {
            setLoadingOrders(prev => ({ ...prev, [orderId]: false }));
            setConfirmDeliverId(null);
        }
    };

    if (loading) return (
        <div role="status" aria-label="Loading deliveries" className="space-y-6">
            <div className="dx-skeleton h-16 w-64 max-w-full" />
            <div className="dx-skeleton h-48" />
            <div className="dx-skeleton h-48" />
        </div>
    );

    if (error) return (
        <div className="dx-alert-error" role="alert">
            <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <div className="space-y-3">
                <p className="font-bold">Could not load deliveries.</p>
                <p className="text-sm text-muted">{error}</p>
                <button type="button" className="dx-btn dx-btn-primary" onClick={refreshData}>Retry</button>
            </div>
        </div>
    );

    const mainCards = [
        { title: 'Deliveries Completed', value: `${stats?.completedToday || 0} / ${stats?.totalDeliveries || 0}`, icon: Target, color: 'text-gold' },
        { title: 'Active Deliveries', value: activeOrders.length, icon: Trophy, color: 'text-success' }
    ];

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-6 md:space-y-8 max-w-7xl mx-auto min-w-0"
        >
            <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 pb-4 border-b border-white/5">
                <div>
                    <h1 className="sr-only">{t('dashboard', { defaultValue: 'Rider dashboard' })}</h1>
                    <BrandLogo size="lg" className="mb-2" />
                    <p className="text-sm text-muted mt-2">Your deliveries for today.</p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {mainCards.map((card, idx) => (
                        <div key={idx} className="glass p-3 sm:p-4 md:p-5 rounded-2xl border border-white/5 flex items-center gap-3 sm:gap-4 hover:border-gold/20 transition-all duration-500 min-w-0">
                            <div className={`hidden min-[420px]:block p-2.5 sm:p-3 rounded-xl bg-white/5 ${card.color} shadow-inner shrink-0`}>
                                <card.icon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-muted text-[11px] sm:text-xs font-bold uppercase tracking-wide break-words">{card.title}</p>
                                <p className="text-lg sm:text-xl font-bold font-sans text-soft-white mt-1.5 break-words">{card.value}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
                {/* Active Delivery Section */}
                <section className="lg:col-span-7 space-y-6 sm:space-y-8 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-bold uppercase tracking-[0.15em] text-gold flex items-center gap-3">
                            <LayoutDashboard className="w-5 h-5" aria-hidden="true" /> {t('active_deliveries', { defaultValue: 'Active Deliveries' })}
                        </h2>
                        {activeOrders.length > 0 && Number(routeInfo.totalDistance) > 0 && (
                            <span className="dx-badge dx-badge-gold">
                                Route: {routeInfo.totalDistance} km
                            </span>
                        )}
                    </div>

                    <div className="space-y-6 sm:space-y-8">
                        <AnimatePresence mode="popLayout">
                            {activeOrders.length > 0 ? (
                                activeOrders.map((order, index) => (
                                    <div key={order._id} className="relative">
                                        <div className="absolute -left-1 sm:-left-4 top-0 bottom-0 flex flex-col items-center" aria-hidden="true">
                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-[10px] shadow-xl z-10 border-2 ${index === 0 ? 'bg-gold text-charcoal border-white/20' : 'bg-white/5 text-white/30 border-white/5'
                                                }`}>
                                                {index + 1}
                                            </div>
                                            {index < activeOrders.length - 1 && (
                                                <div className="flex-1 w-0.5 bg-gradient-to-b from-white/10 to-transparent my-2" />
                                            )}
                                        </div>
                                        <div className="pl-9 sm:pl-8 min-w-0">
                                            <OrderCard
                                                order={order}
                                                onAction={handleAction}
                                                actionLoading={loadingOrders[order._id]}
                                            />
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="min-h-[280px] sm:h-[350px] glass rounded-[2rem] border border-dashed border-white/10 flex flex-col items-center justify-center text-center p-6 sm:p-12"
                                >
                                    <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-6 border border-white/5">
                                        <AlertCircle className="w-8 h-8 text-white/5" />
                                    </div>
                                    <h3 className="text-xl font-serif text-soft-white">No active delivery</h3>
                                    <p className="text-sm text-muted mt-4">Waiting for a delivery assignment. Ready orders appear in the queue.</p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </section>                {/* Available Queue Section */}
                <section className="lg:col-span-5 space-y-6 sm:space-y-8 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-bold uppercase tracking-[0.15em] text-soft-white/60 flex items-center gap-3">
                            <ShoppingBag className="w-5 h-5 text-gold" aria-hidden="true" /> {t('ready_orders', { defaultValue: 'Ready Orders' })}
                        </h2>
                        <span className="dx-badge dx-badge-success" role="status">
                            {availableOrders.length} ready
                        </span>
                    </div>

                    <div className="space-y-4 lg:max-h-[800px] lg:overflow-y-auto lg:no-scrollbar lg:pr-2">
                        <AnimatePresence mode="popLayout">
                            {availableOrders.length === 0 ? (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="p-6 sm:p-12 glass rounded-[2rem] sm:rounded-[2.5rem] border border-dashed border-white/5 text-center shadow-inner flex flex-col items-center justify-center bg-white/[0.01]"
                                >
                                    <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-6 border border-white/5 rotate-12">
                                        <Zap className="w-8 h-8 text-white/5" />
                                    </div>
                                    <p className="text-sm font-black uppercase tracking-[0.2em] leading-none mb-2 text-soft-white">No ready orders yet</p>
                                    <p className="text-sm text-muted">Waiting for the kitchen to dispatch an order.</p>
                                </motion.div>
                            ) : (
                                availableOrders.map((order) => (
                                    <motion.div 
                                        key={order._id} 
                                        className="relative group"
                                        initial={{ opacity: 0, scale: 0.95 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                    >
                                        {order.onRoute && (
                                            <div className="absolute -top-2 -right-1 z-20">
                                                <div className="bg-emerald-500 text-charcoal text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wide shadow-xl flex items-center gap-1 border border-white/20">
                                                    <Zap size={8} className="fill-charcoal" /> On Route
                                                </div>
                                            </div>
                                        )}
                                        <OrderCard
                                            order={order}
                                            onAction={(id) => handleAction(id, order.onRoute ? 'batch' : 'claim')}
                                            actionLoading={loadingOrders[order._id]}
                                            compact={true}
                                        />
                                    </motion.div>
                                ))
                            )}
                        </AnimatePresence>
                    </div>
                </section>
            </div>
            <ConfirmDialog
                open={!!confirmDeliverId}
                title="Mark this order delivered?"
                message="This completes the delivery and cannot be undone. Make sure the customer has the order (and cash is collected for COD)."
                confirmLabel="Yes, delivered"
                busy={!!(confirmDeliverId && loadingOrders[confirmDeliverId])}
                onConfirm={() => handleAction(confirmDeliverId, 'deliver')}
                onCancel={() => setConfirmDeliverId(null)}
            />
        </motion.div>
    );
};

export default Dashboard;

