import { useState, useEffect, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../services/api";
import { orderTypeLabel } from "../components/OrderCard";
import { ArrowLeft, Clock, User, CreditCard, AlertTriangle, RefreshCw } from "lucide-react";

// Server order statuses (server/models/Order.js) in plain kitchen language.
const STATUS_LABELS = {
    PENDING: { label: 'Pending', badge: 'dx-badge-warning' },
    RECEIVED: { label: 'Received', badge: 'dx-badge-warning' },
    CONFIRMED: { label: 'Confirmed', badge: 'dx-badge-info' },
    PREPARING: { label: 'Preparing', badge: 'dx-badge-info' },
    COOKED: { label: 'Cooked', badge: 'dx-badge-success' },
    PACKED: { label: 'Packed', badge: 'dx-badge-success' },
    READY: { label: 'Ready', badge: 'dx-badge-success' },
    READY_FOR_DELIVERY: { label: 'Ready for delivery', badge: 'dx-badge-success' },
    DISPATCHED: { label: 'Dispatched', badge: 'dx-badge-gold' },
    ASSIGNED: { label: 'Rider assigned', badge: 'dx-badge-gold' },
    ACCEPTED: { label: 'Rider accepted', badge: 'dx-badge-gold' },
    PICKED_UP: { label: 'Out for delivery', badge: 'dx-badge-gold' },
    ARRIVED: { label: 'Rider arrived', badge: 'dx-badge-gold' },
    DELIVERY_FAILED: { label: 'Not delivered', badge: 'dx-badge-error' },
    DELIVERED: { label: 'Delivered', badge: 'dx-badge-success' },
    CANCELLED: { label: 'Cancelled', badge: 'dx-badge-error' },
};

const paymentLabel = (order) => {
    const method = (order.paymentMethod || '').toLowerCase();
    if (method === 'cod') return order.isPaid ? 'Cash on delivery — paid' : 'Cash on delivery';
    if (!order.paymentMethod) return 'Not recorded';
    return `${order.paymentMethod.replaceAll('_', ' ')} — ${order.isPaid ? 'paid' : 'not confirmed yet'}`;
};

const OrderDetails = () => {
    const { id } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchOrder = useCallback(async () => {
        if (!id) {
            setError({ message: 'No order was selected.', notFound: true });
            setLoading(false);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get(`/chef/orders/${id}`);
            setOrder(data);
        } catch (err) {
            console.error("Failed to fetch order", err);
            const notFound = err.response?.status === 404;
            setError({
                notFound,
                message: notFound
                    ? 'This order could not be found. It may have been removed.'
                    : (err.response?.data?.message || 'Could not load this order. Check the connection and retry.'),
            });
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => { fetchOrder(); }, [fetchOrder]);

    const backLink = (
        <Link to="/orders" className="dx-btn dx-btn-ghost w-full sm:w-auto min-h-[52px]">
            <ArrowLeft className="w-5 h-5" aria-hidden="true" /> Back to orders queue
        </Link>
    );

    if (loading) return (
        <div role="status" aria-label="Loading order details" className="space-y-6 max-w-5xl mx-auto">
            <div className="dx-skeleton h-14 w-72 max-w-full" />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="dx-skeleton h-96 lg:col-span-2" />
                <div className="dx-skeleton h-64" />
            </div>
            <p className="text-sm text-muted">Loading order details…</p>
        </div>
    );

    if (error || !order) return (
        <div className="max-w-2xl mx-auto space-y-6">
            <h1 className="text-3xl font-serif font-black tracking-tighter">
                {error?.notFound ? 'Order not found' : 'Could not load order'}
            </h1>
            <div className="dx-alert-error" role="alert">
                <AlertTriangle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
                <p className="text-sm">{error?.message || 'This order could not be found.'}</p>
            </div>
            <div className="flex flex-wrap gap-3">
                {!error?.notFound && (
                    <button type="button" className="dx-btn dx-btn-primary" onClick={fetchOrder}>
                        <RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry
                    </button>
                )}
                {backLink}
            </div>
        </div>
    );

    const status = STATUS_LABELS[order.status?.toUpperCase()] ||
        { label: (order.status || 'Unknown status').replaceAll('_', ' '), badge: '' };
    const priority = order.priority?.toLowerCase();
    const items = Array.isArray(order.orderItems) ? order.orderItems : [];
    const customerName = [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ');
    const receivedAt = order.createdAt ? new Date(order.createdAt) : null;

    return (
        <div className="space-y-6 sm:space-y-8 max-w-5xl mx-auto min-w-0">
            <header className="space-y-4">
                {backLink}
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-3xl sm:text-4xl font-serif font-black tracking-tighter break-words">
                            Order <span className="text-gold">#{order.orderNumber || order._id?.slice(-8).toUpperCase()}</span>
                        </h1>
                        <p className="text-muted text-sm mt-1">What to prepare for this order.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {priority === 'vip' && <span className="dx-badge dx-badge-gold">VIP</span>}
                        {priority === 'urgent' && <span className="dx-badge dx-badge-error">Urgent</span>}
                        <span className={`dx-badge ${status.badge}`}>Status: {status.label}</span>
                    </div>
                </div>
            </header>

            {order.specialInstructions && (
                <section aria-labelledby="chef-special-notes" className="dx-alert-error">
                    <AlertTriangle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                        <h2 id="chef-special-notes" className="font-bold">Customer note: check for allergies</h2>
                        <p className="text-sm break-words">{order.specialInstructions}</p>
                    </div>
                </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <section aria-labelledby="chef-order-items" className="dx-card lg:col-span-2 min-w-0">
                    <h2 id="chef-order-items" className="text-xl font-serif font-bold text-gold mb-5">Items to prepare</h2>
                    {items.length === 0 ? (
                        <div className="dx-empty">
                            <p className="font-bold text-soft-white">No items on this order</p>
                            <p className="text-sm mt-1">If this looks wrong, check the orders queue or ask the manager.</p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-white/5">
                            {items.map((item, i) => (
                                <li key={item._id || i} className="flex gap-3 sm:gap-4 items-start py-5 min-w-0">
                                    <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-white/10 shrink-0 bg-surface-2" aria-hidden="true">
                                        {item.image && (
                                            <img
                                                src={item.image}
                                                alt=""
                                                className="w-full h-full object-cover"
                                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                            />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap justify-between items-start gap-2">
                                            <h3 className="text-lg font-bold text-soft-white break-words">{item.name}</h3>
                                            <span className="dx-badge dx-badge-gold">Qty: {item.qty ?? 1}</span>
                                        </div>
                                        {item.variantName && (
                                            <p className="text-sm text-muted mt-1">Variation: <span className="text-soft-white font-semibold">{item.variantName}</span></p>
                                        )}
                                        {item.notes && <p className="dx-alert-error text-sm mt-2 break-words">Note: {item.notes}</p>}
                                        {item.status && (
                                            <p className="text-sm text-muted mt-1">
                                                Item status: <span className="text-soft-white font-semibold">{item.status.replaceAll('_', ' ')}</span>
                                            </p>
                                        )}
                                        {item.selectedOptions?.length > 0 && (
                                            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3" aria-label={`Choices for ${item.name}`}>
                                                {item.selectedOptions.map((c, ci) => (
                                                    <li key={ci} className="bg-white/5 border border-white/5 p-3 rounded-xl min-w-0">
                                                        <span className="block text-xs font-bold text-muted uppercase tracking-wide">
                                                            {c.groupName}
                                                        </span>
                                                        <span className="block text-sm font-bold text-gold break-words">
                                                            {c.optionName}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section aria-labelledby="chef-order-info" className="dx-card min-w-0">
                    <h2 id="chef-order-info" className="text-xl font-serif font-bold text-gold mb-5">Order information</h2>
                    <dl className="space-y-5">
                        <div className="flex items-start gap-3">
                            <User className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0">
                                <dt className="text-xs font-bold text-muted uppercase tracking-wide">Customer</dt>
                                <dd className="font-bold text-soft-white break-words">{customerName || 'Name not provided'}</dd>
                            </div>
                        </div>
                        <div className="flex items-start gap-3">
                            <Clock className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0">
                                <dt className="text-xs font-bold text-muted uppercase tracking-wide">Time received</dt>
                                <dd className="font-bold text-soft-white break-words">
                                    {receivedAt && !Number.isNaN(receivedAt.getTime())
                                        ? <time dateTime={receivedAt.toISOString()}>{receivedAt.toLocaleString()}</time>
                                        : 'Not recorded'}
                                </dd>
                            </div>
                        </div>
                        {order.orderType && (
                            <div className="flex items-start gap-3">
                                <Clock className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                                <div className="min-w-0">
                                    <dt className="text-xs font-bold text-muted uppercase tracking-wide">Order type</dt>
                                    <dd className="font-bold text-soft-white capitalize">{orderTypeLabel(order)}</dd>
                                </div>
                            </div>
                        )}
                        <div className="flex items-start gap-3">
                            <CreditCard className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0">
                                <dt className="text-xs font-bold text-muted uppercase tracking-wide">Payment</dt>
                                <dd className="font-bold text-gold break-words">{paymentLabel(order)}</dd>
                            </div>
                        </div>
                    </dl>
                    <p className="text-sm text-muted mt-6">
                        To start cooking or mark this order ready, use the orders queue.
                    </p>
                    <Link to="/orders" className="dx-btn dx-btn-primary w-full mt-3">Open orders queue</Link>
                </section>
            </div>
        </div>
    );
};

export default OrderDetails;
