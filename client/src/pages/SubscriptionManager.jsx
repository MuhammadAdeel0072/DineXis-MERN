import { useState, useEffect, useCallback, useRef } from 'react';
import {
    Calendar, Clock, Plus, Trash2, CheckCircle, ArrowLeft, Wallet,
    Minus, Loader2, X, Play, Pause,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import apiClient from '../services/apiClient';

/**
 * NOTE: this page is not currently linked from the router — /plans
 * (PlansPage + PlanEditor) is the live meal-plan flow. It is kept working
 * against the real subscription API: pause/resume/cancel endpoints and
 * the create payload the server requires (duration enum, item name/size/price).
 */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DURATIONS = [
    { label: 'Weekly', value: '1 Week' },
    { label: 'Monthly', value: '1 Month' },
];

const SubscriptionManager = () => {
    const { user, refreshProfile } = useAuth();
    const [subscriptions, setSubscriptions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [products, setProducts] = useState([]);
    const [productsError, setProductsError] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [formError, setFormError] = useState('');
    const [topUpAmount, setTopUpAmount] = useState('');
    const [topUpError, setTopUpError] = useState('');
    const [toppingUp, setToppingUp] = useState(false);
    const closeRef = useRef(null);

    const [newSub, setNewSub] = useState({ day: 'Monday', time: '20:00', items: [], duration: '1 Week' });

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

    const fetchProducts = useCallback(async () => {
        try {
            setProductsError(false);
            const { data } = await apiClient.get('/products');
            setProducts(Array.isArray(data) ? data : []);
        } catch {
            setProductsError(true);
        }
    }, []);

    useEffect(() => {
        fetchSubscriptions();
        fetchProducts();
    }, [fetchSubscriptions, fetchProducts]);

    useEffect(() => {
        if (!showAdd) return undefined;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape' && !isSubmitting) setShowAdd(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [showAdd, isSubmitting]);

    const subtotal = newSub.items.reduce((acc, item) => acc + item.price * (item.qty || 1), 0);

    const handleCreateSubscription = async () => {
        if (isSubmitting) return;
        if (newSub.items.length === 0) {
            setFormError('Choose at least one dish for this plan.');
            return;
        }
        const conflict = subscriptions.find((s) =>
            s.status === 'ACTIVE'
            && (s.schedule || []).some((sc) => sc.day === newSub.day && sc.time === newSub.time)
        );
        if (conflict) {
            setFormError(`You already have an active plan on ${newSub.day} at ${newSub.time}. Pick a different day or time.`);
            return;
        }
        setFormError('');
        setIsSubmitting(true);
        try {
            await apiClient.post('/subscriptions', {
                duration: newSub.duration,
                deliveryDays: [newSub.day],
                deliveryTime: newSub.time,
                mealsPerDay: newSub.items.reduce((acc, i) => acc + (i.qty || 1), 0),
                totalPrice: subtotal,
                schedule: [{
                    day: newSub.day,
                    time: newSub.time,
                    items: newSub.items.map((i) => ({
                        product: i._id,
                        name: i.name,
                        qty: i.qty || 1,
                        size: i.selectedVariant?.name || 'Regular',
                        price: i.price,
                    })),
                }],
            });
            toast.success('Meal plan created. Confirm payment on the meal plans page to start it.');
            setShowAdd(false);
            setNewSub({ day: 'Monday', time: '20:00', items: [], duration: '1 Week' });
            fetchSubscriptions();
        } catch (err) {
            setFormError(err.response?.data?.message || 'We could not create this plan. Your choices are still here — please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const runAction = async (sub, action, successMessage) => {
        if (busyId) return;
        setBusyId(sub._id);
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

    // The server has no /toggle or DELETE route: pause/resume/cancel are
    // the real endpoints (same ones PlansPage uses).
    const toggleSubscription = (sub) => (sub.status === 'ACTIVE'
        ? runAction(sub, () => apiClient.put(`/subscriptions/${sub._id}/pause`), 'Meal plan paused.')
        : runAction(sub, () => apiClient.put(`/subscriptions/${sub._id}/resume`), 'Meal plan resumed.'));

    const cancelSubscription = (sub) => {
        if (!window.confirm('Stop this meal plan? Future deliveries will be cancelled. This cannot be undone.')) return;
        runAction(
            sub,
            () => apiClient.put(`/subscriptions/${sub._id}/cancel`, { reason: 'User request' }),
            'Meal plan stopped.'
        );
    };

    const handleTopUp = async (e) => {
        e.preventDefault();
        if (toppingUp) return;
        const amount = Number(topUpAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            setTopUpError('Enter an amount greater than 0.');
            return;
        }
        setTopUpError('');
        setToppingUp(true);
        try {
            await apiClient.post('/subscriptions/wallet/topup', { amount });
            toast.success(`Rs. ${amount.toLocaleString()} added to your wallet.`);
            setTopUpAmount('');
            refreshProfile();
        } catch (err) {
            setTopUpError(err.response?.data?.message || 'Top-up failed. Please try again.');
        } finally {
            setToppingUp(false);
        }
    };

    const toggleItem = (product) => {
        setFormError('');
        setNewSub((prev) => ({
            ...prev,
            items: prev.items.some((i) => i._id === product._id)
                ? prev.items.filter((i) => i._id !== product._id)
                : [...prev.items, { ...product, qty: 1 }],
        }));
    };

    const changeQty = (productId, delta) => {
        setNewSub((prev) => ({
            ...prev,
            items: prev.items.map((i) => (i._id === productId
                ? { ...i, qty: Math.max(1, (i.qty || 1) + delta) }
                : i)),
        }));
    };

    return (
        <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 max-w-6xl">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end mb-10 gap-6">
                <div>
                    <Link to="/plans" className="inline-flex items-center gap-2 min-h-[44px] text-muted hover:text-gold text-sm font-bold mb-2">
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to meal plans
                    </Link>
                    <h1 className="text-4xl sm:text-5xl font-serif font-black text-white leading-tight">
                        Weekly <span className="text-gold">meal plans</span>
                    </h1>
                    <p className="dx-help mt-2">Choose dishes once and we deliver them on schedule.</p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full lg:w-auto">
                    <div className="dx-card px-5 py-4">
                        <div className="flex items-center gap-3 mb-3">
                            <Wallet className="w-5 h-5 text-gold" aria-hidden="true" />
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-gold">Wallet balance</p>
                                <p className="text-xl font-bold text-white">Rs. {(user?.walletBalance || 0).toLocaleString()}</p>
                            </div>
                        </div>
                        <form onSubmit={handleTopUp} noValidate className="flex gap-2">
                            <div className="flex-1 min-w-0">
                                <label htmlFor="sub-topup-amount" className="sr-only">Top-up amount in rupees</label>
                                <input
                                    id="sub-topup-amount"
                                    type="number"
                                    min="1"
                                    inputMode="numeric"
                                    value={topUpAmount}
                                    onChange={(e) => setTopUpAmount(e.target.value)}
                                    aria-invalid={Boolean(topUpError)}
                                    aria-describedby={topUpError ? 'sub-topup-error' : undefined}
                                    placeholder="Amount (Rs.)"
                                    className="dx-input"
                                />
                            </div>
                            <button type="submit" disabled={toppingUp} className="dx-btn-primary shrink-0">
                                {toppingUp ? 'Adding…' : 'Top up'}
                            </button>
                        </form>
                        {topUpError && <p id="sub-topup-error" role="alert" className="dx-field-error">{topUpError}</p>}
                    </div>
                    <button type="button" onClick={() => setShowAdd(true)} className="dx-btn-primary shrink-0 w-full sm:w-auto min-h-[48px]">
                        <Plus className="w-4 h-4" aria-hidden="true" /> New plan
                    </button>
                </div>
            </div>

            {loading ? (
                <div role="status" aria-label="Loading meal plans" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-64" />)}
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
                    <h2 className="text-2xl font-serif text-white font-black mb-2">No meal plans yet</h2>
                    <p className="mb-6">Create a plan and we will bring your chosen dishes on the day and time you pick.</p>
                    <button type="button" onClick={() => setShowAdd(true)} className="dx-btn-primary">
                        Create your first plan
                    </button>
                </div>
            ) : (
                <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {subscriptions.map((sub) => {
                        const firstSlot = (sub.schedule || [])[0] || {};
                        const isActive = sub.status === 'ACTIVE';
                        const busy = busyId === sub._id;
                        return (
                            <li key={sub._id} className="dx-card p-5 sm:p-6 flex flex-col min-w-0">
                                <div className="flex justify-between items-start gap-3 mb-5">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-3 bg-gold/10 rounded-2xl text-gold shrink-0">
                                            <Calendar className="w-6 h-6" aria-hidden="true" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gold">
                                                {firstSlot.day || sub.deliveryDays?.join(', ') || 'Meal plan'}
                                            </p>
                                            <p className="text-xl font-serif font-black text-white dx-break">
                                                {firstSlot.time ? `at ${firstSlot.time}` : sub.duration}
                                            </p>
                                        </div>
                                    </div>
                                    <span className={isActive ? 'dx-badge dx-badge-success' : sub.status === 'PAUSED' ? 'dx-badge dx-badge-warning' : 'dx-badge'}>
                                        Status: {sub.status === 'PENDING' ? 'Waiting for payment' : (sub.status || 'Unknown').toLowerCase()}
                                    </span>
                                </div>

                                {(firstSlot.items || []).length > 0 ? (
                                    <ul className="space-y-2 mb-5 flex-1">
                                        {firstSlot.items.map((item, i) => (
                                            <li key={i} className="flex justify-between items-center gap-3 bg-white/[0.02] p-3 rounded-2xl border border-white/5">
                                                <span className="flex items-center gap-3 min-w-0">
                                                    {item.product?.image && (
                                                        <img src={item.product.image} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                                                    )}
                                                    <span className="min-w-0">
                                                        <span className="block text-white font-bold text-sm truncate">
                                                            {item.qty} × {item.name || item.product?.name || 'Dish'}
                                                        </span>
                                                        {item.size && <span className="block text-xs text-muted">{item.size}</span>}
                                                    </span>
                                                </span>
                                                <span className="text-gold font-black text-sm shrink-0">
                                                    Rs. {((item.price ?? item.product?.price ?? 0) * item.qty).toLocaleString()}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="dx-help mb-5 flex-1">No dishes recorded for this plan.</p>
                                )}

                                <div className="pt-4 border-t border-white/5 space-y-3">
                                    {firstSlot.day && (
                                        <p className="flex items-center gap-2 text-sm text-muted">
                                            <Clock className="w-4 h-4" aria-hidden="true" />
                                            Delivery: {firstSlot.day} at {firstSlot.time}
                                        </p>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                        {(isActive || sub.status === 'PAUSED') && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => toggleSubscription(sub)}
                                                className={isActive ? 'dx-btn-ghost flex-1' : 'dx-btn-primary flex-1'}
                                            >
                                                {busy
                                                    ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                                    : isActive
                                                        ? <Pause className="w-4 h-4" aria-hidden="true" />
                                                        : <Play className="w-4 h-4" aria-hidden="true" />}
                                                {isActive ? 'Pause plan' : 'Resume plan'}
                                            </button>
                                        )}
                                        {!['CANCELLED', 'EXPIRED', 'COMPLETED'].includes(sub.status) && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => cancelSubscription(sub)}
                                                aria-label="Stop this meal plan"
                                                className="dx-btn-danger flex-1"
                                            >
                                                <Trash2 className="w-4 h-4" aria-hidden="true" /> Stop plan
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {showAdd && (
                <div className="dx-modal-backdrop z-[100] items-start sm:items-center bg-black/80 overflow-y-auto" onClick={() => !isSubmitting && setShowAdd(false)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="create-plan-title"
                        className="dx-card dx-modal-panel w-full max-w-4xl overflow-y-auto p-5 sm:p-10 relative my-2 sm:my-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            ref={closeRef}
                            type="button"
                            onClick={() => setShowAdd(false)}
                            disabled={isSubmitting}
                            aria-label="Close create plan form"
                            className="dx-touch absolute top-4 right-4 flex items-center justify-center rounded-2xl border border-white/10 text-muted hover:text-white disabled:opacity-50"
                        >
                            <X className="w-5 h-5" aria-hidden="true" />
                        </button>

                        <h2 id="create-plan-title" className="text-2xl sm:text-4xl font-serif font-black text-white mb-2 pr-12">
                            Create a <span className="text-gold">meal plan</span>
                        </h2>
                        <p className="dx-help mb-8">Choose a delivery day, time, how long the plan runs, and your dishes.</p>

                        {formError && <div role="alert" className="dx-alert-error mb-6"><p>{formError}</p></div>}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                            <div className="space-y-7">
                                <fieldset>
                                    <legend className="dx-label">1. Delivery day *</legend>
                                    <div className="flex flex-wrap gap-2">
                                        {DAYS.map((d) => (
                                            <button
                                                key={d}
                                                type="button"
                                                aria-pressed={newSub.day === d}
                                                onClick={() => setNewSub({ ...newSub, day: d })}
                                                className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-bold ${
                                                    newSub.day === d
                                                        ? 'bg-gold text-charcoal border-gold'
                                                        : 'bg-white/5 border-white/10 text-muted hover:border-gold/40 hover:text-white'
                                                }`}
                                            >
                                                {d.slice(0, 3)}
                                            </button>
                                        ))}
                                    </div>
                                </fieldset>

                                <div>
                                    <label htmlFor="new-plan-time" className="dx-label">2. Delivery time *</label>
                                    <input
                                        id="new-plan-time"
                                        type="time"
                                        required
                                        value={newSub.time}
                                        onChange={(e) => setNewSub({ ...newSub, time: e.target.value })}
                                        className="dx-input [color-scheme:dark]"
                                    />
                                </div>

                                <fieldset>
                                    <legend className="dx-label">3. How long? *</legend>
                                    <div className="grid grid-cols-2 gap-3">
                                        {DURATIONS.map((dur) => (
                                            <button
                                                key={dur.value}
                                                type="button"
                                                aria-pressed={newSub.duration === dur.value}
                                                onClick={() => setNewSub({ ...newSub, duration: dur.value })}
                                                className={`min-h-[44px] py-3 rounded-xl border text-sm font-bold ${
                                                    newSub.duration === dur.value
                                                        ? 'bg-gold/10 border-gold text-gold'
                                                        : 'bg-white/5 border-white/10 text-muted hover:border-gold/40 hover:text-white'
                                                }`}
                                            >
                                                {dur.label}
                                            </button>
                                        ))}
                                    </div>
                                </fieldset>
                            </div>

                            <div className="flex flex-col">
                                <h3 className="dx-label">4. Choose dishes *</h3>
                                <div className="flex-1 bg-white/[0.02] border border-white/5 rounded-3xl p-3 sm:p-4 min-w-0 flex flex-col">
                                    {productsError ? (
                                        <div role="alert" className="dx-alert-error">
                                            <p className="flex-1">We could not load the menu.</p>
                                            <button type="button" onClick={fetchProducts} className="dx-btn-ghost shrink-0">Retry</button>
                                        </div>
                                    ) : products.length === 0 ? (
                                        <p role="status" className="dx-help p-2">Loading menu…</p>
                                    ) : (
                                        <ul className="flex-1 overflow-y-auto max-h-64 sm:max-h-80 space-y-2 pr-1 overscroll-contain">
                                            {products.map((p) => {
                                                const selected = newSub.items.find((i) => i._id === p._id);
                                                return (
                                                    <li key={p._id} className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-x-3 gap-y-2 ${selected ? 'border-gold bg-gold/10' : 'border-white/5 bg-white/5'}`}>
                                                        <button
                                                            type="button"
                                                            aria-pressed={Boolean(selected)}
                                                            onClick={() => toggleItem(p)}
                                                            className="flex items-center gap-3 flex-1 min-w-0 min-h-[44px] text-left"
                                                        >
                                                            {p.image && <img src={p.image} alt="" className="w-10 h-10 sm:w-12 sm:h-12 object-cover rounded-xl shrink-0" />}
                                                            <span className="min-w-0">
                                                                <span className="block text-sm font-bold text-white truncate">{p.name}</span>
                                                                <span className="block text-sm text-gold font-bold">Rs. {p.price}</span>
                                                            </span>
                                                            {selected && <CheckCircle className="w-5 h-5 text-gold shrink-0" aria-hidden="true" />}
                                                        </button>
                                                        {selected && (
                                                            <span className="flex items-center gap-1 bg-charcoal/60 p-1 rounded-xl border border-white/10 shrink-0">
                                                                <button
                                                                    type="button"
                                                                    aria-label={`Decrease quantity of ${p.name}`}
                                                                    disabled={selected.qty <= 1}
                                                                    onClick={() => changeQty(p._id, -1)}
                                                                    className="dx-touch flex items-center justify-center text-white disabled:opacity-40"
                                                                >
                                                                    <Minus className="w-4 h-4" aria-hidden="true" />
                                                                </button>
                                                                <span aria-live="polite" className="text-sm font-black text-white w-6 text-center">{selected.qty}</span>
                                                                <button
                                                                    type="button"
                                                                    aria-label={`Increase quantity of ${p.name}`}
                                                                    onClick={() => changeQty(p._id, 1)}
                                                                    className="dx-touch flex items-center justify-center text-white"
                                                                >
                                                                    <Plus className="w-4 h-4" aria-hidden="true" />
                                                                </button>
                                                            </span>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}

                                    <div className="pt-5 mt-4 border-t border-white/5 space-y-4 sticky bottom-0 md:static bg-surface md:bg-transparent pb-1 md:pb-0">
                                        <div className="flex flex-wrap justify-between gap-4">
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-widest text-muted mb-1">Plan total</p>
                                                <p className="text-2xl sm:text-3xl font-black text-white font-serif dx-break">Rs. {subtotal.toLocaleString()}</p>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-[10px] font-black uppercase tracking-widest text-muted mb-1">Wallet after plan</p>
                                                <p className={`text-xl font-bold ${(user?.walletBalance || 0) < subtotal ? 'text-error' : 'text-success'}`}>
                                                    Rs. {((user?.walletBalance || 0) - subtotal).toLocaleString()}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleCreateSubscription}
                                            disabled={isSubmitting || newSub.items.length === 0}
                                            className="dx-btn-primary w-full py-4 uppercase tracking-widest"
                                        >
                                            {isSubmitting
                                                ? <><Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Creating plan…</>
                                                : <><CheckCircle className="w-5 h-5" aria-hidden="true" /> Create plan</>}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setShowAdd(false)}
                                            disabled={isSubmitting}
                                            className="dx-btn-ghost w-full"
                                        >
                                            Cancel
                                        </button>
                                        {newSub.items.length === 0 && (
                                            <p className="text-sm text-muted text-center">Choose at least one dish to continue.</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SubscriptionManager;
