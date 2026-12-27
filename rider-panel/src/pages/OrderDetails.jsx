import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
    ArrowLeft,
    MapPin,
    Phone,
    User,
    Clock,
    ShoppingBag,
    Navigation,
    CheckCircle,
    Truck,
    AlertCircle,
    Banknote,
    CreditCard,
    PackageCheck,
    RefreshCw
} from 'lucide-react';
import { useRider } from '../hooks/useRider';
import toast from 'react-hot-toast';
import RiderMap from '../components/RiderMap';
import ConfirmDialog from '../components/ConfirmDialog';
import FailedDelivery from '../components/FailedDelivery';

const STATUS_BADGES = {
    READY_FOR_DELIVERY: { label: 'Ready — not assigned yet', badge: 'dx-badge-gold' },
    DISPATCHED: { label: 'Ready — not assigned yet', badge: 'dx-badge-gold' },
    ASSIGNED: { label: 'Assigned to you', badge: 'dx-badge-info' },
    ACCEPTED: { label: 'Accepted — pick up from kitchen', badge: 'dx-badge-info' },
    PICKED_UP: { label: 'Out for delivery', badge: 'dx-badge-warning' },
    ARRIVED: { label: 'Arrived at customer', badge: 'dx-badge-warning' },
    DELIVERY_FAILED: { label: 'Not delivered', badge: 'dx-badge-error' },
    DELIVERED: { label: 'Delivered', badge: 'dx-badge-success' },
    CANCELLED: { label: 'Cancelled', badge: 'dx-badge-error' },
};

const OrderDetails = () => {
    const { id } = useParams();
    const {
        myOrders,
        availableOrders,
        loading: contextLoading,
        error: contextError,
        refreshData,
        claim,
        accept,
        pickup,
        arrive,
        collect,
        deliver,
        location
    } = useRider();

    const [actionLoading, setActionLoading] = useState(false);
    const [actionError, setActionError] = useState('');
    const [confirmAction, setConfirmAction] = useState(null); // 'collect' | 'deliver'

    // Derive from context lists so status updates show immediately
    // (previously a stale local copy + a loading flag that never cleared
    // left deep links / refreshes on an endless spinner).
    const order = [...myOrders, ...availableOrders].find((o) => o._id === id) || null;

    const backLink = (
        <Link to="/orders" className="dx-btn dx-btn-ghost w-full sm:w-auto min-h-[52px]">
            <ArrowLeft className="w-5 h-5" aria-hidden="true" /> Back to deliveries
        </Link>
    );

    if (!order && contextLoading) return (
        <div role="status" aria-label="Loading order details" className="space-y-6 max-w-4xl mx-auto">
            <div className="dx-skeleton h-14 w-72 max-w-full" />
            <div className="dx-skeleton h-64" />
            <div className="dx-skeleton h-48" />
            <p className="text-sm text-muted">Loading order details…</p>
        </div>
    );

    if (!order) return (
        <div className="max-w-2xl mx-auto space-y-6">
            <h1 className="text-3xl font-serif font-black tracking-tighter">
                {contextError ? 'Could not load deliveries' : 'Order not found'}
            </h1>
            <div className="dx-alert-error" role="alert">
                <AlertCircle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
                <p className="text-sm">
                    {contextError || 'This order is not in your deliveries. It may already be delivered or assigned to another rider.'}
                </p>
            </div>
            <div className="flex flex-wrap gap-3">
                <button type="button" className="dx-btn dx-btn-primary" onClick={refreshData}>
                    <RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry
                </button>
                {backLink}
            </div>
        </div>
    );

    const isCOD = (order.paymentMethod || '').toLowerCase() === 'cod';
    const cashCollected = Boolean(order.codCollected);
    const statusInfo = STATUS_BADGES[order.status] ||
        { label: (order.status || 'Unknown status').replaceAll('_', ' '), badge: '' };
    const customerName = [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ');
    const phone = order.shippingAddress?.phoneNumber;
    const address = order.shippingAddress?.address;
    const items = Array.isArray(order.orderItems) ? order.orderItems : [];
    const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

    const runAction = async (type) => {
        if (actionLoading) return;
        setActionLoading(true);
        setActionError('');
        const labels = {
            claim: 'Order accepted. It is now assigned to you.',
            accept: 'Assignment accepted. Pick up the order from the kitchen.',
            pickup: 'Delivery started.',
            arrive: 'Marked as arrived.',
            collect: `Rs. ${order.totalPrice} cash collected.`,
            deliver: 'Order delivered. Well done!',
        };
        try {
            switch (type) {
                case 'claim': await claim(order._id); break;
                case 'accept': await accept(order._id); break;
                case 'pickup': await pickup(order._id); break;
                case 'arrive': await arrive(order._id); break;
                // Record collection on the server (POST /rider/collect-cash/:id);
                // previously this page only flipped local state.
                case 'collect': await collect(order._id); break;
                case 'deliver': await deliver(order._id, cashCollected); break;
                default: throw new Error('Unknown action');
            }
            toast.success(labels[type] || 'Done.');
            setConfirmAction(null);
        } catch (error) {
            const message = error.response?.data?.message || 'That action failed. Check your connection and retry.';
            setActionError(message);
            toast.error(message);
            setConfirmAction(null);
        } finally {
            setActionLoading(false);
        }
    };

    const openNavigation = () => {
        const { lat, lng } = order.shippingAddress || {};
        const destination = (lat && lng) ? `${lat},${lng}` : encodeURIComponent(address || '');
        if (!destination) return;
        window.open(
            `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`,
            '_blank',
            'noopener,noreferrer'
        );
    };

    const actionButton = (type, label, busyLabel, Icon, primary = true) => (
        <button
            type="button"
            onClick={() => (type === 'collect' || type === 'deliver' ? setConfirmAction(type) : runAction(type))}
            disabled={actionLoading}
            aria-busy={actionLoading}
            className={`dx-btn w-full min-h-[56px] text-base ${primary ? 'dx-btn-primary' : 'dx-btn-ghost'}`}
        >
            <Icon className="w-5 h-5" aria-hidden="true" />
            {actionLoading ? busyLabel : label}
        </button>
    );

    return (
        <div className="max-w-4xl mx-auto space-y-6 min-w-0">
            <header className="space-y-4">
                {backLink}
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-3xl font-serif font-black tracking-tighter text-soft-white">
                            Order <span className="text-gold">details</span>
                        </h1>
                        <p className="text-sm text-muted mt-1">
                            Order #{order.orderNumber || order._id.slice(-6).toUpperCase()}
                        </p>
                    </div>
                    <span className={`dx-badge ${statusInfo.badge}`}>Status: {statusInfo.label}</span>
                </div>
            </header>

            {order.status === 'DELIVERED' && (
                <p role="status" className="dx-alert-success text-sm">
                    <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" />
                    This order has been delivered. No further action is needed.
                </p>
            )}
            {order.status === 'DELIVERY_FAILED' && (
                <p role="status" className="dx-alert-error text-sm">
                    <AlertCircle className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
                    Bring this order back to the restaurant. A manager decides what happens next.
                </p>
            )}
            {actionError && (
                <p role="alert" className="dx-alert-error text-sm">
                    <AlertCircle className="w-5 h-5 text-error shrink-0" aria-hidden="true" /> {actionError}
                </p>
            )}

            <div className="flex flex-col lg:grid lg:grid-cols-12 gap-6 lg:items-start">
                <div className="order-2 lg:order-none lg:col-span-8 space-y-6 min-w-0 w-full">
                    <section aria-labelledby="rider-order-items" className="dx-card">
                        <h2 id="rider-order-items" className="text-lg font-serif font-bold text-gold flex items-center gap-2 mb-5">
                            <ShoppingBag className="w-5 h-5" aria-hidden="true" /> Order items
                        </h2>
                        {items.length === 0 ? (
                            <div className="dx-empty">
                                <p className="font-bold text-soft-white">No items listed</p>
                                <p className="text-sm mt-1">Check with the kitchen before leaving.</p>
                            </div>
                        ) : (
                            <ul className="space-y-3">
                                {items.map((item, idx) => (
                                    <li key={item._id || idx} className="flex items-center justify-between gap-3 p-3 sm:p-4 bg-white/[0.02] rounded-2xl border border-white/5 min-w-0">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl overflow-hidden border border-white/10 bg-surface-2 shrink-0" aria-hidden="true">
                                                {item.image && (
                                                    <img src={item.image} alt="" className="w-full h-full object-cover"
                                                        onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-sm font-bold text-soft-white break-words">{item.name}</p>
                                                <p className="text-xs text-muted mt-0.5">
                                                    Qty: {item.qty ?? 1}
                                                    {item.variantName ? ` · ${item.variantName}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        {Number.isFinite(item.price) && (
                                            <p className="text-sm font-bold text-gold shrink-0">Rs. {item.price * (item.qty ?? 1)}</p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        <div className="mt-6 pt-5 border-t border-white/5 flex flex-wrap justify-between items-end gap-4">
                            <div>
                                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-2">Payment</p>
                                <span className={`dx-badge ${isCOD && !cashCollected ? 'dx-badge-warning' : 'dx-badge-success'}`}>
                                    {isCOD
                                        ? <><Banknote className="w-3.5 h-3.5" aria-hidden="true" /> {cashCollected ? 'Cash collected' : 'Cash on delivery — collect cash'}</>
                                        : <><CreditCard className="w-3.5 h-3.5" aria-hidden="true" /> {order.isPaid ? 'Paid online' : 'Prepaid'}</>}
                                </span>
                            </div>
                            <div className="text-right">
                                <p className="text-xs font-bold uppercase tracking-wide text-muted mb-1">Order total</p>
                                <p className="text-2xl sm:text-3xl font-serif font-black text-soft-white break-words">
                                    {Number.isFinite(order.totalPrice) ? `Rs. ${order.totalPrice}` : 'Not recorded'}
                                </p>
                            </div>
                        </div>
                    </section>

                    <section aria-labelledby="rider-order-timeline" className="dx-card">
                        <h2 id="rider-order-timeline" className="text-lg font-serif font-bold text-gold flex items-center gap-2 mb-5">
                            <Clock className="w-5 h-5" aria-hidden="true" /> Status history
                        </h2>
                        {history.length === 0 ? (
                            <p className="text-sm text-muted">No status updates recorded yet.</p>
                        ) : (
                            <ol className="space-y-4">
                                {history.map((entry, idx) => {
                                    const when = entry.timestamp ? new Date(entry.timestamp) : null;
                                    const isLatest = idx === history.length - 1;
                                    return (
                                        <li key={idx} className="flex gap-3 min-w-0">
                                            <span aria-hidden="true" className={`mt-1.5 w-3 h-3 rounded-full shrink-0 border ${isLatest ? 'bg-gold border-gold' : 'bg-white/15 border-white/20'}`} />
                                            <div className="min-w-0">
                                                <p className="text-sm font-bold text-soft-white">
                                                    {(entry.status || '').replaceAll('_', ' ')}
                                                    {isLatest && <span className="dx-badge dx-badge-gold ml-2">Latest</span>}
                                                </p>
                                                {when && !Number.isNaN(when.getTime()) && (
                                                    <p className="text-xs text-muted">
                                                        <time dateTime={when.toISOString()}>
                                                            {when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                                        </time>
                                                    </p>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </section>
                </div>

                <div className="contents lg:block lg:col-span-4 lg:space-y-6 min-w-0">
                    <section aria-labelledby="rider-customer" className="order-3 lg:order-none dx-card space-y-5 w-full min-w-0">
                        <h2 id="rider-customer" className="text-lg font-serif font-bold text-gold flex items-center gap-2">
                            <User className="w-5 h-5" aria-hidden="true" /> Customer
                        </h2>
                        <p className="text-lg font-bold text-soft-white break-words">{customerName || 'Name not provided'}</p>

                        <div className="flex items-start gap-3">
                            <MapPin className="w-5 h-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0">
                                <p className="text-xs font-bold uppercase tracking-wide text-muted">Delivery address</p>
                                <p className="text-sm font-semibold text-soft-white break-words">
                                    {address || (['DELIVERED', 'CANCELLED'].includes(order.status) ? 'Hidden: this order is finished' : 'Address not provided')}
                                    {order.shippingAddress?.area ? ` (${order.shippingAddress.area})` : ''}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-start gap-3">
                            <Phone className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0">
                                <p className="text-xs font-bold uppercase tracking-wide text-muted">Phone</p>
                                <p className="text-sm font-semibold text-soft-white break-all">{phone || (['DELIVERED', 'CANCELLED'].includes(order.status) ? 'Hidden: this order is finished' : 'Phone not provided')}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3">
                            <button
                                type="button"
                                onClick={openNavigation}
                                disabled={!address && !(order.shippingAddress?.lat && order.shippingAddress?.lng)}
                                className="dx-btn dx-btn-ghost w-full"
                            >
                                <Navigation className="w-5 h-5" aria-hidden="true" /> Open directions
                            </button>
                            {phone && (
                                <a
                                    href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                                    aria-label={`Call customer at ${phone}`}
                                    className="dx-btn dx-btn-ghost w-full"
                                >
                                    <Phone className="w-5 h-5" aria-hidden="true" /> Call customer
                                </a>
                            )}
                        </div>

                        <div className="pt-4 border-t border-white/5">
                            <h3 className="text-sm font-bold text-gold mb-3">Delivery map</h3>
                            <RiderMap order={order} riderLoc={location} allOrders={myOrders} />
                            <p className="dx-hint">
                                If the map does not load, use the address above with Open directions.
                            </p>
                        </div>
                    </section>

                    <section aria-labelledby="rider-next-action" className="order-1 lg:order-none space-y-4 w-full min-w-0">
                        <h2 id="rider-next-action" className="sr-only">Next action</h2>

                        {(order.status === 'READY_FOR_DELIVERY' || order.status === 'DISPATCHED') &&
                            actionButton('claim', 'Accept this order', 'Accepting…', PackageCheck)}
                        {order.status === 'ASSIGNED' &&
                            actionButton('accept', 'Accept assignment', 'Accepting…', CheckCircle)}
                        {order.status === 'ACCEPTED' &&
                            actionButton('pickup', 'Picked up — start delivery', 'Starting…', Truck)}
                        {order.status === 'PICKED_UP' &&
                            actionButton('arrive', 'I have arrived', 'Saving…', Navigation)}

                        {order.status === 'ARRIVED' && isCOD && !cashCollected && (
                            <>
                                <div className="dx-card border-gold/30 flex flex-wrap items-center gap-4">
                                    <Banknote className="w-8 h-8 text-gold shrink-0" aria-hidden="true" />
                                    <div>
                                        <p className="text-xs font-bold uppercase tracking-wide text-muted">Cash to collect</p>
                                        <p className="text-2xl font-serif font-black text-soft-white">Rs. {order.totalPrice}</p>
                                    </div>
                                </div>
                                {actionButton('collect', `Collect Rs. ${order.totalPrice}`, 'Saving…', Banknote)}
                            </>
                        )}

                        {order.status === 'ARRIVED' && (!isCOD || cashCollected) && (
                            <>
                                {isCOD && (
                                    <p role="status" className="dx-alert-success text-sm">
                                        <CheckCircle className="w-5 h-5 text-success shrink-0" aria-hidden="true" />
                                        Rs. {order.totalPrice} cash collected.
                                    </p>
                                )}
                                {actionButton('deliver', 'Mark delivered', 'Saving…', CheckCircle)}
                            </>
                        )}

                        <FailedDelivery order={order} />

                        <p className="text-sm text-muted text-center px-2">
                            Check the customer name before handing over the order.
                        </p>
                    </section>
                </div>
            </div>

            <ConfirmDialog
                open={confirmAction === 'collect'}
                title={`Collect Rs. ${order.totalPrice} cash?`}
                message="Confirm the customer has paid you the full amount in cash. This is recorded on the order."
                confirmLabel="Yes, cash collected"
                busy={actionLoading}
                onConfirm={() => runAction('collect')}
                onCancel={() => setConfirmAction(null)}
            />
            <ConfirmDialog
                open={confirmAction === 'deliver'}
                title="Mark this order delivered?"
                message={isCOD
                    ? 'This completes the delivery and cannot be undone. Make sure the customer has the order and the cash is collected.'
                    : 'This completes the delivery and cannot be undone. Make sure the customer has the order.'}
                confirmLabel="Yes, delivered"
                busy={actionLoading}
                onConfirm={() => runAction('deliver')}
                onCancel={() => setConfirmAction(null)}
            />
        </div>
    );
};

export default OrderDetails;
