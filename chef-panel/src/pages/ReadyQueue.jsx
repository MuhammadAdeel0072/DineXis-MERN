import { useState } from "react";
import toast from "react-hot-toast";
import { useOrderContext } from "../hooks/useOrderContext";
import { dispatchOrder } from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
    CheckCircle,
    ChefHat,
    AlertCircle
} from "lucide-react";
import OrderCard from "../components/OrderCard";
import { orderTypeLabel } from "../utils/orderType";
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
        const loadingToast = toast.loading("Saving...");
        try {
            const feedback = feedbacks[id] || "";
            await dispatchOrder(id, feedback);

            toast.dismiss(loadingToast);
            toast.success('Riders can now take this order.');

            // Clear feedback for this order
            setFeedbacks(prev => {
                const New = { ...prev };
                delete New[id];
                return New;
            });
        } catch (error) {
            toast.dismiss(loadingToast);
            toast.error(error.response?.data?.message || "Failed to dispatch order. Please try again.");
            console.error(error);
        } finally { setBusyId(null); setConfirmDispatchId(null); refreshOrders(); }
    };

    const updateFeedback = (id, val) => {
        setFeedbacks(prev => ({ ...prev, [id]: val }));
    };

    if (loading) return (
        <div role="status" aria-label="Loading ready queue" className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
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
        <div className="space-y-6 md:space-y-10">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <h1 className="text-3xl sm:text-4xl font-serif font-black mb-1 tracking-tighter break-words">
                        Ready <span className="text-gold ml-1">Queue</span>
                    </h1>
                    <p className="text-muted text-sm">Cooked orders waiting for a rider, or to be collected.</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <span className="dx-badge dx-badge-success" role="status">
                        <CheckCircle className="w-4 h-4" aria-hidden="true" />
                        {filteredOrders?.length || 0} ready
                    </span>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 md:gap-8">
                <AnimatePresence mode="popLayout">
                    {filteredOrders.length === 0 ? (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="col-span-full py-12 sm:py-20 px-4 text-center glass rounded-[2rem] sm:rounded-[3rem] border border-white/5"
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
                                actionText="Offer to riders"
                                onMainAction={orderTypeLabel(order) === 'Delivery' ? () => setConfirmDispatchId(order._id) : undefined}
                            >
                                {orderTypeLabel(order) !== 'Delivery' ? (
                                    <p className="text-sm text-muted">Handed over at the counter.</p>
                                ) : <div className="space-y-2 mt-2">
                                    <label htmlFor={`feedback-${order._id}`} className="dx-label">Chef feedback (optional)</label>
                                    <textarea
                                        id={`feedback-${order._id}`}
                                        value={feedbacks[order._id] || ""}
                                        onChange={(e) => updateFeedback(order._id, e.target.value)}
                                        placeholder="Optional note for the rider…" maxLength={300}
                                        className="dx-input resize-none h-24"
                                    />
                                </div>}
                            </OrderCard>
                        ))
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={!!confirmDispatchId}
                title="Offer this order to riders?"
                message="It leaves this screen and riders can take it. This cannot be undone from the kitchen station."
                confirmLabel="Yes, offer it"
                busy={!!busyId}
                onConfirm={() => handleDispatch(confirmDispatchId)}
                onCancel={() => setConfirmDispatchId(null)}
            />
        </div>
    );
};

export default ReadyQueue;
