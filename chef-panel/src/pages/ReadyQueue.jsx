import { useState } from "react";
import toast from "react-hot-toast";
import { useOrderContext } from "../context/OrderContext";
import { dispatchOrder } from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
    CheckCircle,
    ChefHat,
    AlertCircle
} from "lucide-react";
import OrderCard from "../components/OrderCard";
import ConfirmDialog from "../components/ConfirmDialog";

const ReadyQueue = () => {
    const { orders, loading, error, refreshOrders } = useOrderContext();
    const [busyId, setBusyId] = useState(null);
    const [confirmDispatchId, setConfirmDispatchId] = useState(null);
    const [feedbacks, setFeedbacks] = useState({});

    // Ready Queue shows READY_FOR_DELIVERY, READY, COOKED, PACKED
    const validStatuses = ['READY_FOR_DELIVERY', 'READY', 'COOKED', 'PACKED'];
    const filteredOrders = orders.filter(o => validStatuses.includes(o.status?.toUpperCase()));

    const handleDispatch = async (id) => {
        if (busyId) return;
        setBusyId(id);
        const loadingToast = toast.loading("Dispatching order...");
        try {
            const feedback = feedbacks[id] || "";
            await dispatchOrder(id, feedback);

            toast.dismiss(loadingToast);
            toast.success("Dispatched Successfully! 🚚");

            // Clear feedback for this order
            setFeedbacks(prev => {
                const New = { ...prev };
                delete New[id];
                return New;
            });
        } catch (error) {
            toast.dismiss(loadingToast);
            toast.error("Failed to dispatch order. Please try again.");
            console.error(error);
        } finally { setBusyId(null); setConfirmDispatchId(null); }
    };

    const updateFeedback = (id, val) => {
        setFeedbacks(prev => ({ ...prev, [id]: val }));
    };

    if (loading) return (
        <div role="status" aria-label="Loading ready queue" className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {[0,1,2,3].map(i => <div key={i} className="dx-skeleton h-72" />)}
        </div>
    );

    if (error) return (
        <div className="dx-alert-error" role="alert">
            <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <div className="space-y-3">
                <p className="font-bold">Could not load the ready queue.</p>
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
                        Ready <span className="text-gold ml-1">Queue</span>
                    </h1>
                    <p className="text-soft-white/40 tracking-[0.2em] uppercase text-[10px] font-bold italic">Awaiting Dispatch</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2 px-4 py-2 bg-green-500/10 text-green-500 rounded-xl border border-green-500/20 text-[10px] font-bold uppercase tracking-widest">
                        <CheckCircle className="w-4 h-4" aria-hidden="true" />
                        Ready: {filteredOrders?.length || 0}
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
                            <ChefHat className="w-16 h-16 text-success/50 mx-auto mb-6" aria-hidden="true" />
                            <h2 className="text-2xl font-serif text-soft-white uppercase tracking-widest">No Ready Orders</h2>
                            <p className="text-muted text-sm mt-2">Station is clear — nothing awaiting dispatch.</p>
                        </motion.div>
                    ) : (
                        filteredOrders.map((order) => (
                            <OrderCard
                                key={order._id}
                                order={order}
                                isUpdating={busyId === order._id}
                                actionText="Ready for Dispatch"
                                onMainAction={() => setConfirmDispatchId(order._id)}
                            >
                                <div className="space-y-2 mt-2">
                                    <label htmlFor={`feedback-${order._id}`} className="dx-label">Chef feedback (optional)</label>
                                    <textarea
                                        id={`feedback-${order._id}`}
                                        value={feedbacks[order._id] || ""}
                                        onChange={(e) => updateFeedback(order._id, e.target.value)}
                                        placeholder="Add notes for the staff..."
                                        className="dx-input resize-none h-20 text-sm"
                                    />
                                </div>
                            </OrderCard>
                        ))
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={!!confirmDispatchId}
                title="Dispatch this order?"
                message="It will leave the kitchen and become available to riders. This cannot be undone from the kitchen station."
                confirmLabel="Yes, dispatch"
                busy={!!busyId}
                onConfirm={() => handleDispatch(confirmDispatchId)}
                onCancel={() => setConfirmDispatchId(null)}
            />
        </div>
    );
};

export default ReadyQueue;
