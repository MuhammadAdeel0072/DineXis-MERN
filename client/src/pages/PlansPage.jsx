import { useEffect, useState, useCallback } from 'react';
import { Calendar, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useSocket } from '../hooks/useSocket';
import apiClient from '../services/apiClient';
import Wallet from '../components/Wallet';
import { useAuth } from '../hooks/useAuth';
import { ActionBar, Empty, Loading, Notice, PageHead, Sheet } from '../components/ui';
import { day, hour, money } from '../utils/money';

const STATUS = {
    ACTIVE: { label: 'Active', badge: 'dx-badge dx-badge-success' },
    PAUSED: { label: 'Paused', badge: 'dx-badge dx-badge-warning' },
    PENDING: { label: 'Waiting for payment', badge: 'dx-badge dx-badge-warning' },
    CANCELLED: { label: 'Stopped', badge: 'dx-badge dx-badge-error' },
    EXPIRED: { label: 'Finished', badge: 'dx-badge' },
    COMPLETED: { label: 'Finished', badge: 'dx-badge' },
};

const SHORT = (days) => days.map((d) => d.slice(0, 3)).join(', ');

const PlansPage = () => {
    const { socket } = useSocket();
    const { user, refreshProfile } = useAuth();
    const [subscriptions, setSubscriptions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [asking, setAsking] = useState(null); // { plan, what: 'pay' | 'stop' }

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
            setAsking(null);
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

    // Activation is the existing payment-confirmation endpoint PlanEditor uses.
    const handlePayNow = (plan) => {
        runAction(
            plan,
            () => apiClient.post(`/subscriptions/${plan._id}/activate`),
            'Payment confirmed. Your meal plan is now active.'
        );
    };

    const handleStop = (plan) => {
        runAction(
            plan,
            () => apiClient.put(`/subscriptions/${plan._id}/cancel`, { reason: 'User request' }),
            'Meal plan stopped.'
        );
    };

    return (
        <div className="dx-narrow pb-8">
            <PageHead title="Meal plans" back />
            <div className="mb-5"><Wallet balance={user?.walletBalance} onDone={refreshProfile} /></div>
            {loading ? <Loading label="Loading your meal plans" />
                : loadError ? <Notice kind="error" title="Your meal plans could not be loaded" action={<button type="button" onClick={fetchSubscriptions} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
                    : subscriptions.length === 0 ? <Empty icon={Calendar} title="Decide your dinners once">Pick your dishes, days and times for one week up to two months. We bring them on time.</Empty>
                        : (
                            <ul className="space-y-4">
                                {subscriptions.map((plan) => {
                                    const status = STATUS[plan.status] || { label: plan.status || 'Unknown', badge: 'dx-badge' };
                                    const busy = busyId === plan._id;
                                    const over = ['CANCELLED', 'EXPIRED', 'COMPLETED'].includes(plan.status);
                                    const all = plan.startDate && plan.endDate ? Math.max(1, Math.round((new Date(plan.endDate) - new Date(plan.startDate)) / 86400000)) : 0;
                                    const left = Math.max(0, Math.min(all, plan.remainingDays ?? 0));
                                    const name = `${plan.duration} meal plan`;
                                    return (
                                        <li key={plan._id} aria-label={name} className="dx-card p-5">
                                            <h2 className="dx-h3 dx-break">{name}</h2>
                                            <span className={`${status.badge} mt-2`}><span className="sr-only">Status: </span>{status.label}</span>
                                            <p className="mt-3 dx-break">{plan.deliveryDays?.length > 0 && SHORT(plan.deliveryDays)}{plan.deliveryTime && ` at ${hour(plan.deliveryTime)}`}</p>
                                            <p className="text-sm text-soft">{money(plan.totalPrice)}{plan.endDate && ` · ends on ${day(plan.endDate)}`}</p>
                                            {['ACTIVE', 'PAUSED'].includes(plan.status) && all > 0 && (
                                                <div className="mt-3">
                                                    <div role="progressbar" aria-label="Days used" aria-valuemin={0} aria-valuemax={all} aria-valuenow={all - left} className="h-2 rounded-full bg-sand overflow-hidden"><div className="h-full rounded-full bg-brand" style={{ width: `${((all - left) / all) * 100}%` }} /></div>
                                                    <p className="text-sm text-soft mt-2">{left} of {all} days left</p>
                                                </div>
                                            )}
                                            {plan.status === 'PENDING' && <p className="text-sm text-soft mt-2">It starts once the payment is confirmed.</p>}
                                            {!over && (
                                                <div className="flex flex-wrap gap-2.5 mt-4">
                                                    {plan.status === 'PENDING' && <button type="button" disabled={busy} onClick={() => setAsking({ plan, what: 'pay' })} aria-label={`Confirm payment of the ${name}`} className="dx-btn-primary dx-small">Confirm payment</button>}
                                                    <Link to={`/plans/edit/${plan._id}`} aria-label={`Edit the ${name}`} className="dx-btn-ghost dx-small">Edit</Link>
                                                    {plan.status === 'ACTIVE' && <button type="button" disabled={busy} onClick={() => handlePause(plan)} aria-label={`Pause the ${name}`} className="dx-btn-ghost dx-small">{busy ? 'Pausing…' : 'Pause'}</button>}
                                                    {plan.status === 'PAUSED' && <button type="button" disabled={busy} onClick={() => handleResume(plan)} aria-label={`Resume the ${name}`} className="dx-btn-primary dx-small">{busy ? 'Resuming…' : 'Resume'}</button>}
                                                    <button type="button" disabled={busy} onClick={() => setAsking({ plan, what: 'stop' })} aria-label={`Stop the ${name}`} className="dx-btn-danger dx-small">Stop</button>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
            <ActionBar className="md:mt-6"><Link to="/plans/new" className="dx-btn-primary w-full"><Plus className="w-5 h-5" aria-hidden="true" />Start a new plan</Link></ActionBar>
            <Sheet open={asking?.what === 'stop'} title="Stop this meal plan?" onClose={() => setAsking(null)}>
                <p className="dx-help mb-5">No more deliveries will come. This cannot be undone.</p>
                <div className="space-y-3"><button type="button" disabled={Boolean(busyId)} onClick={() => handleStop(asking.plan)} className="dx-btn-danger w-full">{busyId ? 'Stopping…' : 'Stop the plan'}</button><button type="button" onClick={() => setAsking(null)} className="dx-btn-ghost w-full">Keep my plan</button></div>
            </Sheet>
            <Sheet open={asking?.what === 'pay'} title="Confirm your payment" onClose={() => setAsking(null)}>
                <p className="dx-help mb-5">Confirm the payment of <strong className="text-ink">{money(asking?.plan.totalPrice)}</strong> and start this meal plan.</p>
                <div className="space-y-3"><button type="button" disabled={Boolean(busyId)} onClick={() => handlePayNow(asking.plan)} className="dx-btn-primary w-full">{busyId ? 'Confirming…' : 'Confirm payment'}</button><button type="button" onClick={() => setAsking(null)} className="dx-btn-ghost w-full">Not now</button></div>
            </Sheet>
        </div>
    );
};

export default PlansPage;
