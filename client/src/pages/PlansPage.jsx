import { useEffect, useState, useCallback } from 'react';
import {
    Calendar, Clock, Plus, Play, Pause, CalendarDays, UtensilsCrossed, CreditCard, Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useSocket } from '../context/SocketContext';
import apiClient from '../services/apiClient';

const STATUS = {
    ACTIVE: { label: 'Active', badge: 'dx-badge dx-badge-success' },
    PAUSED: { label: 'Paused', badge: 'dx-badge dx-badge-warning' },
    PENDING: { label: 'Waiting for payment', badge: 'dx-badge dx-badge-warning' },
    CANCELLED: { label: 'Stopped', badge: 'dx-badge dx-badge-error' },
    EXPIRED: { label: 'Finished', badge: 'dx-badge' },
    COMPLETED: { label: 'Finished', badge: 'dx-badge' },
};

const PlansPage = () => {
    const { socket } = useSocket();
    const [subscriptions, setSubscriptions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const navigate = useNavigate();

    const fetchSubscriptions = useCallback(async () => {
        try {
            setLoading(true);
            setLoadError(false);
            const { data } = await apiClient.get('/subscriptions');
            setSubscriptions(Array.isArray(data) ? data : []);
        } catch {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchSubscriptions(); }, [fetchSubscriptions]);

    useEffect(() => {
        if (!socket) return undefined;
        const upsert = (updated) => {
            if (!updated?._id) return;
            setSubscriptions((prev) => prev.map((s) => (s._id === updated._id ? updated : s)));
        };
        const onPaused = (updated) => { upsert(updated); toast.success('Meal plan paused'); };
        const onResumed = (updated) => { upsert(updated); toast.success('Meal plan resumed'); };
        const onCompleted = ({ message } = {}) => {
            fetchSubscriptions();
            if (message) toast.success(message);
        };
        socket.on('subscriptionUpdated', upsert);
        socket.on('subscriptionPaused', onPaused);
        socket.on('subscriptionResumed', onResumed);
        socket.on('subscriptionCompleted', onCompleted);
        return () => {
            socket.off('subscriptionUpdated', upsert);
            socket.off('subscriptionPaused', onPaused);
            socket.off('subscriptionResumed', onResumed);
            socket.off('subscriptionCompleted', onCompleted);
        };
    }, [socket, fetchSubscriptions]);

    const runAction = async (plan, action, successMessage) => {
        if (busyId) return;
        setBusyId(plan._id);
        try {
            await action();
            toast.success(successMessage);
            await fetchSubscriptions();
        } catch (err) {
            toast.error(err.response?.data?.message || 'That did not work. Please try again.');
        } finally {
            setBusyId(null);
        }
    };

    const handlePause = (plan) => runAction(
        plan,
        () => apiClient.put(`/subscriptions/${plan._id}/pause`),
        'Meal plan paused. No deliveries will be made until you resume it.'
    );

    const handleResume = (plan) => runAction(
        plan,
        () => apiClient.put(`/subscriptions/${plan._id}/resume`),
        'Meal plan resumed.'
    );

    // "Pay now" previously linked to /checkout/:id, which is not a route.
    // Activation is the existing payment-confirmation endpoint PlanEditor uses.
    const handlePayNow = (plan) => {
        if (!window.confirm(
            `Confirm payment of Rs. ${plan.totalPrice?.toLocaleString() ?? ''} and start this meal plan?`
        )) return;
        runAction(
            plan,
            () => apiClient.post(`/subscriptions/${plan._id}/activate`),
            'Payment confirmed. Your meal plan is now active.'
        );
    };

    const handleStop = (plan) => {
        if (!window.confirm(
            'Stop this meal plan? Future deliveries will be cancelled. This cannot be undone.'
        )) return;
        runAction(
            plan,
            () => apiClient.put(`/subscriptions/${plan._id}/cancel`, { reason: 'User request' }),
            'Meal plan stopped.'
        );
    };

    return (
        <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 max-w-6xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-10 gap-6">
                <div>
                    <h1 className="text-4xl sm:text-5xl font-serif font-bold text-white mb-2">My meal plans</h1>
                    <p className="dx-help">
                        Regular deliveries of your chosen dishes. Pause, resume, edit, or stop a plan here.
                    </p>
                </div>
                <button type="button" onClick={() => navigate('/plans/new')} className="dx-btn-primary shrink-0 w-full md:w-auto min-h-[48px]">
                    <Plus className="w-4 h-4" aria-hidden="true" /> Start a new plan
                </button>
            </div>

            {loading ? (
                <div role="status" aria-label="Loading meal plans" className="space-y-4">
                    {[0, 1].map((i) => <div key={i} className="dx-skeleton h-40" />)}
                    <p className="dx-help">Loading your meal plans…</p>
                </div>
            ) : loadError ? (
                <div role="alert" className="dx-alert-error">
                    <p className="flex-1">We could not load your meal plans. Please check your connection and try again.</p>
                    <button type="button" onClick={fetchSubscriptions} className="dx-btn-ghost shrink-0">Retry</button>
                </div>
            ) : subscriptions.length === 0 ? (
                <div className="dx-empty">
                    <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-5">
                        <Calendar className="w-8 h-8 text-gold" aria-hidden="true" />
                    </div>
                    <h2 className="text-xl text-white font-serif font-bold mb-2">No meal plans yet</h2>
                    <p className="mb-6">
                        Pick your dishes, delivery days, and time once — we will bring your food
                        on schedule for a week up to two months.
                    </p>
                    <button type="button" onClick={() => navigate('/plans/new')} className="dx-btn-primary">
                        Start your first plan
                    </button>
                </div>
            ) : (
                <ul className="space-y-4">
                    {subscriptions.map((plan) => {
                        const status = STATUS[plan.status] || { label: plan.status || 'Unknown', badge: 'dx-badge' };
                        const busy = busyId === plan._id;
                        const canStop = !['CANCELLED', 'EXPIRED', 'COMPLETED'].includes(plan.status);
                        return (
                            <li key={plan._id} className="dx-card p-5 sm:p-6 flex flex-col md:flex-row min-w-0 items-start md:items-center gap-5">
                                <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white/5 rounded-2xl flex flex-col items-center justify-center border border-white/10 shrink-0" aria-label={`${plan.remainingDays ?? 0} days remaining`}>
                                    <span className="text-gold font-bold text-2xl leading-none">{plan.remainingDays ?? '—'}</span>
                                    <span className="text-muted text-[10px] font-bold uppercase tracking-widest mt-1">Days left</span>
                                </div>

                                <div className="flex-1 min-w-0 w-full">
                                    <div className="flex flex-wrap items-center gap-3 mb-2">
                                        <h2 className="text-lg font-bold text-white dx-break">{plan.duration} meal plan</h2>
                                        <span className={status.badge}>Status: {status.label}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
                                        {plan.deliveryDays?.length > 0 && (
                                            <span className="flex items-center gap-1.5">
                                                <CalendarDays className="w-4 h-4" aria-hidden="true" />
                                                {plan.deliveryDays.join(', ')}
                                            </span>
                                        )}
                                        {plan.deliveryTime && (
                                            <span className="flex items-center gap-1.5">
                                                <Clock className="w-4 h-4" aria-hidden="true" />
                                                Delivery at {plan.deliveryTime}
                                            </span>
                                        )}
                                        {plan.mealsPerDay != null && (
                                            <span className="flex items-center gap-1.5">
                                                <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
                                                {plan.mealsPerDay} meal{plan.mealsPerDay === 1 ? '' : 's'} per day
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-2 text-sm text-muted">
                                        Price: <span className="text-gold font-bold">Rs. {plan.totalPrice?.toLocaleString() ?? '—'}</span>
                                        {plan.endDate && (
                                            <> · Ends on {new Date(plan.endDate).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</>
                                        )}
                                    </p>
                                    {plan.status === 'PENDING' && (
                                        <p className="mt-2 text-sm text-warning">
                                            This plan has not started yet. Confirm payment to activate it.
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                                    {plan.status === 'ACTIVE' && (
                                        <button type="button" disabled={busy} onClick={() => handlePause(plan)} className="dx-btn-ghost flex-1 md:flex-none" aria-label={`Pause ${plan.duration} meal plan`}>
                                            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Pause className="w-4 h-4" aria-hidden="true" />}
                                            Pause
                                        </button>
                                    )}
                                    {plan.status === 'PAUSED' && (
                                        <button type="button" disabled={busy} onClick={() => handleResume(plan)} className="dx-btn-primary flex-1 md:flex-none" aria-label={`Resume ${plan.duration} meal plan`}>
                                            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
                                            Resume
                                        </button>
                                    )}
                                    {plan.status === 'PENDING' && (
                                        <button type="button" disabled={busy} onClick={() => handlePayNow(plan)} className="dx-btn-primary flex-1 md:flex-none" aria-label={`Pay and activate ${plan.duration} meal plan`}>
                                            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CreditCard className="w-4 h-4" aria-hidden="true" />}
                                            {busy ? 'Confirming…' : 'Pay and start'}
                                        </button>
                                    )}
                                    {canStop && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => navigate(`/plans/edit/${plan._id}`)}
                                                className="dx-btn-ghost flex-1 md:flex-none"
                                                aria-label={`Edit ${plan.duration} meal plan`}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => handleStop(plan)}
                                                className="dx-btn-danger flex-1 md:flex-none"
                                                aria-label={`Stop ${plan.duration} meal plan`}
                                            >
                                                Stop plan
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default PlansPage;
