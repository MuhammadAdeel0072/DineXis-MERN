import { useState } from "react";
import toast from "react-hot-toast";
import { useOrderContext } from "../context/OrderContext";
import { startCookingOrder, markOrderReady } from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
    ChefHat,
    Activity,
    AlertCircle
} from "lucide-react";
import OrderCard from "../components/OrderCard";
import ConfirmDialog from "../components/ConfirmDialog";

const ActiveOrders = () => {
    const { orders, loading, error, refreshOrders } = useOrderContext();
    const [busyId, setBusyId] = useState(null);
    const [confirmReadyId, setConfirmReadyId] = useState(null);
    const [filter, setFilter] = useState('all');

    // Live Queue shows PENDING, RECEIVED, PLACED and PREPARING
    const validStatuses = ['PENDING', 'RECEIVED', 'PLACED', 'CONFIRMED', 'PREPARING'];
    const activeOrders = orders.filter(o => validStatuses.includes(o.status?.toUpperCase()));

    const filteredOrders = activeOrders.filter(o => {
        if (filter === 'all') return true;
        if (filter === 'progress') return o.status === 'PREPARING';
        if (filter === 'urgent') return o.priority === 'urgent' || o.priority === 'URGENT' || o.priority === 'vip' || o.priority === 'VIP';
        return true;
    });

    const handleStartCooking = async (id) => {
        if (busyId) return;
        setBusyId(id);
        try {
            await startCookingOrder(id);
            toast.success("Cooking Started! 🔥");
        } catch (error) {
            toast.error("Failed to start cooking.");
            console.error(error);
        } finally { setBusyId(null); }
    };

    const handleMarkReady = async (id) => {
        if (busyId) return;
        setBusyId(id);
        try {
            await markOrderReady(id);
            toast.success("Successfully Order is Ready! ✅");
        } catch (error) {
            toast.error("Failed to mark order as ready.");
            console.error(error);
        } finally { setBusyId(null); setConfirmReadyId(null); }
    };

    if (loading) return (
        <div role="status" aria-label="Loading active orders" className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {[0,1,2,3].map(i => <div key={i} className="dx-skeleton h-72" />)}
        </div>
    );

    if (error) return (
        <div className="dx-alert-error" role="alert">
            <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <div className="space-y-3">
                <p className="font-bold">Could not load the live queue.</p>
                <p className="text-sm text-muted">{error}</p>
                <button type="button" className="dx-btn dx-btn-primary" onClick={refreshOrders}>Retry</button>
            </div>
        </div>
    );

    return (
        <div className="space-y-10 pb-20">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <h1 className="text-4xl font-serif font-black mb-1 tracking-tighter">
                        Live <span className="text-gold ml-1">Orders Queue</span>
                    </h1>
                    <p className="text-soft-white/40 tracking-[0.2em] uppercase text-[10px] font-bold italic">Awaiting Preparation</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
                        {[
                            { id: 'all', label: 'All Orders' },
                            { id: 'progress', label: 'Progress' },
                            { id: 'urgent', label: 'Urgent' }
                        ].map(f => (
                            <button
                                type="button"
                                key={f.id}
                                onClick={() => setFilter(f.id)}
                                aria-pressed={filter === f.id}
                                className={`min-h-[48px] px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest transition-all ${filter === f.id ? 'bg-gold text-charcoal shadow-lg' : 'text-muted hover:text-soft-white'
                                    }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 px-4 py-2 bg-gold/10 text-gold rounded-xl border border-gold/20 text-[10px] font-bold uppercase tracking-widest">
                        <Activity className="w-4 h-4 animate-pulse" />
                        Queue: {filteredOrders?.length || 0}
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-8">
                <AnimatePresence mode="popLayout">
                    {filteredOrders.length === 0 ? (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="col-span-full py-20 text-center glass rounded-[3rem] border border-white/5"
                        >
                            <ChefHat className="w-16 h-16 text-gold/40 mx-auto mb-6" aria-hidden="true" />
                            <h2 className="text-2xl font-serif text-soft-white uppercase tracking-widest">No Active Orders</h2>
                            <p className="text-muted text-sm mt-2">{filter === 'all' ? 'Waiting for new orders…' : 'No orders match this filter.'}</p>
                            {filter !== 'all' && (
                                <button type="button" className="dx-btn dx-btn-ghost mt-6" onClick={() => setFilter('all')}>Show all orders</button>
                            )}
                        </motion.div>
                    ) : (
                        filteredOrders.map((order) => (
                            <OrderCard
                                key={order._id}
                                order={order}
                                isUpdating={busyId === order._id}
                                actionText={order.status?.toUpperCase() === 'PREPARING' ? "Mark as Ready" : "Start Cooking"}
                                onMainAction={() => order.status?.toUpperCase() === 'PREPARING' ? setConfirmReadyId(order._id) : handleStartCooking(order._id)}
                            />
                        ))
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={!!confirmReadyId}
                title="Mark this order ready?"
                message="It will move to the ready queue for dispatch. This cannot be undone from the kitchen station."
                confirmLabel="Yes, mark ready"
                busy={!!busyId}
                onConfirm={() => handleMarkReady(confirmReadyId)}
                onCancel={() => setConfirmReadyId(null)}
            />
        </div>
    );
};

export default ActiveOrders;
