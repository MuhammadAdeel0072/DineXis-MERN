import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MapPin, Package, Phone, Truck, UserCheck, Clock, AlertCircle, ArrowLeft } from 'lucide-react';
import { useOrderTracking } from '../hooks/useOrderTracking';
import OrderStatusStepper from '../components/OrderStatusStepper';
import ETAIndicator from '../components/ETAIndicator';
import OrderProgress from '../components/OrderProgress';
import PaymentRetry from '../components/PaymentRetry';
import PayOnline from '../components/PayOnline';
import ReviewCard from '../components/ReviewCard';
import { cancelOrder, downloadReceipt } from '../services/orderService';
import { useCollectAt } from '../services/settingsService';
import { statusLabel } from '../utils/statusLabel';
import { methodText, paymentText } from '../utils/paymentText';

const Amount = ({ label, value, strong }) => <div className={`flex justify-between gap-4 ${strong ? 'text-white font-bold text-lg border-t border-white/10 pt-3 mt-3' : 'text-muted text-sm'}`}><dt>{label}</dt><dd className="whitespace-nowrap">Rs. {value}</dd></div>;

const TrackOrderPage = () => {
    const { id } = useParams();
    const { order, loading, error, missing, isLive, finished, refresh } = useOrderTracking(id);
    const collectAt = useCollectAt(order);
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);

    const act = async (work, failed) => {
        if (busy) return;
        setBusy(true);
        try { await work(); } catch (err) { toast.error(err.response?.data?.message || failed); } finally { setBusy(false); }
    };
    const cancel = () => act(async () => {
        try { await cancelOrder(id); toast.success('Your order was cancelled'); } finally { setConfirming(false); await refresh(); }
    }, 'Could not cancel this order');

    if (loading && !order) {
        return (
            <div role="status" aria-label="Loading order tracking" className="container mx-auto px-4 sm:px-6 py-16 max-w-4xl space-y-6">
                <div className="dx-skeleton h-10 w-56" />
                <div className="dx-skeleton h-64" />
                <div className="dx-skeleton h-8 w-full" />
                <div className="dx-skeleton h-8 w-2/3" />
                <p className="dx-help">Loading your order status…</p>
            </div>
        );
    }

    if (error && !order && !missing) {
        return (
            <div className="container mx-auto px-4 sm:px-6 py-20 max-w-xl text-center">
                <div className="w-16 h-16 bg-error/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-error/20">
                    <AlertCircle className="w-8 h-8 text-error" aria-hidden="true" />
                </div>
                <h1 className="text-3xl font-serif font-black text-white mb-3">We could not load this order</h1>
                <p role="alert" className="dx-help mb-8">{error}</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <button type="button" onClick={refresh} className="dx-btn-primary">Try again</button>
                    <Link to="/orders" className="dx-btn-ghost">Back to my orders</Link>
                </div>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="dx-empty max-w-xl mx-auto my-16 mx-4 sm:mx-auto">
                <h1 className="text-2xl font-serif font-bold text-white mb-3">Order not found</h1>
                <p className="mb-6">This order may not exist, or it may belong to a different account.</p>
                <Link to="/orders" className="dx-btn-primary">Back to my orders</Link>
            </div>
        );
    }

    const address = order.shippingAddress || {};
    const addressLine = [address.address || address.streetAddress, address.area, address.city]
        .filter(Boolean).join(', ');
    const isOutForDelivery = ['OUT_FOR_DELIVERY', 'PICKED_UP', 'ARRIVED'].includes(order.status);
    const isPickup = order.orderType === 'pickup';

    return (
        <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-14 max-w-5xl">
            <Link to="/orders" className="inline-flex items-center gap-2 min-h-[44px] text-muted hover:text-gold text-sm font-bold mb-4">
                <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to my orders
            </Link>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                <div>
                    <h1 className="text-3xl sm:text-4xl font-serif font-black text-white tracking-tight">
                        Track your order
                    </h1>
                    <p className="dx-help mt-1 dx-break">
                        Order #{order.orderNumber || id?.slice(-8).toUpperCase()}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <span className="dx-badge dx-badge-info">Status: {statusLabel(order.status, order)}</span>
                    {!finished && <span className="text-sm text-muted">{isLive ? 'Updates by itself' : 'Checked every 15 seconds'}</span>}
                </div>
            </div>

            {error && (
                <div role="alert" className="dx-alert-error mb-6">
                    <p className="flex-1">The latest update could not be loaded. Showing the last known status.</p>
                    <button type="button" onClick={refresh} className="dx-btn-ghost shrink-0">Retry</button>
                </div>
            )}

            <div className="dx-card p-4 sm:p-10 mb-8 sm:mb-10">
                {!finished && order.status !== 'DELIVERY_FAILED' && !(isPickup && order.status === 'READY_FOR_DELIVERY') && <div className="mb-6">
                    <ETAIndicator from={order.estimatedFrom} to={order.estimatedDeliveryTime} orderType={order.orderType} />
                </div>}

                <OrderStatusStepper currentStatus={order.status} orderType={order.orderType} />

                <div className="mt-6 sm:mt-8 rounded-[1.5rem] bg-white/[0.03] border border-white/10 p-5 sm:p-8 text-center">
                    {isOutForDelivery ? (
                        <>
                            <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-gold/20">
                                <Truck className="w-8 h-8 text-gold" aria-hidden="true" />
                            </div>
                            <h2 className="text-xl font-serif font-black text-white mb-2">Your food is on its way</h2>
                            <p className="dx-help">The rider is heading to your delivery address.</p>
                        </>
                    ) : order.status === 'DELIVERED' ? (
                        <>
                            <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-success/20">
                                <Package className="w-8 h-8 text-success" aria-hidden="true" />
                            </div>
                            <h2 className="text-xl font-serif font-black text-white mb-2">{isPickup ? 'Collected' : 'Delivered'}</h2>
                            <p className="dx-help">Enjoy your meal. You can reorder this order from your order history.</p>
                            <Link to="/order-history" className="dx-btn-ghost mt-5">View order history</Link>
                        </>
                    ) : order.status === 'DELIVERY_FAILED' ? (
                        <>
                            <h2 className="text-xl font-serif font-black text-white mb-2">We could not deliver your order</h2>
                            <p className="dx-help">The rider could not hand it over. Please call the restaurant to agree what happens next.</p>
                        </>
                    ) : order.status === 'CANCELLED' ? (
                        <>
                            <h2 className="text-xl font-serif font-black text-white mb-2">This order was cancelled</h2>
                            {order.cancelReason && <p className="dx-help dx-break">Reason: {order.cancelReason}</p>}
                        </>
                    ) : (
                        <>
                            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/10">
                                <Package className="w-8 h-8 text-muted" aria-hidden="true" />
                            </div>
                            <h2 className="text-lg font-serif font-black text-white mb-2">{isPickup && order.status === 'READY_FOR_DELIVERY' ? 'Ready to collect' : 'Still at the restaurant'}</h2>
                            <p className="dx-help">{isPickup ? 'Show your order number at the counter.' : 'We will tell you when a rider sets off.'}</p>
                        </>
                    )}
                </div>

                <div className="pt-6 sm:pt-8 border-t border-white/5 mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                    <section aria-labelledby="track-address-heading" className="space-y-4">
                        <h2 id="track-address-heading" className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-muted">
                            <MapPin className="w-4 h-4 text-gold" aria-hidden="true" /> {isPickup ? 'Pickup' : 'Delivery address'}
                        </h2>
                        <div className="bg-white/[0.02] p-5 rounded-2xl border border-white/5">
                            {address.fullName && (
                                <p className="text-lg font-serif font-black text-white mb-1 dx-break">{address.fullName}</p>
                            )}
                            <p className="text-sm text-muted leading-relaxed dx-break">{isPickup ? collectAt : addressLine || 'Address not recorded'}</p>
                            {address.phoneNumber && (
                                <p className="text-sm text-muted mt-2 dx-break">Phone: {address.phoneNumber}</p>
                            )}
                        </div>
                    </section>

                    {!isPickup && (order.rider || !finished) && <section aria-labelledby="track-rider-heading" className="space-y-4">
                        <h2 id="track-rider-heading" className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-muted">
                            <UserCheck className="w-4 h-4 text-gold" aria-hidden="true" /> Your rider
                        </h2>
                        {order.rider ? (
                            <div className="bg-gold/5 p-5 rounded-2xl border border-gold/20">
                                <div className="flex flex-wrap items-center gap-3 mb-3">
                                    <p className="text-lg font-serif font-black text-white dx-break">{order.rider.name}</p>
                                    <span className={order.status === 'DELIVERED' ? 'dx-badge dx-badge-success' : 'dx-badge dx-badge-warning'}>
                                        {order.status === 'DELIVERED' ? 'Delivered' : statusLabel(order.status, order)}
                                    </span>
                                </div>
                                {order.rider.phone ? (
                                    <a href={`tel:${order.rider.phone}`} className="dx-btn-primary w-full sm:w-auto dx-break">
                                        <Phone className="w-4 h-4" aria-hidden="true" />
                                        Call rider: {order.rider.phone}
                                    </a>
                                ) : !finished && (
                                    <p className="dx-help">You can call the rider once the food is on its way.</p>
                                )}
                            </div>
                        ) : (
                            <div className="bg-white/[0.02] p-6 rounded-2xl border border-dashed border-white/10 text-center">
                                <Clock className="w-6 h-6 text-muted mx-auto mb-3" aria-hidden="true" />
                                <p className="dx-help">A rider has not been assigned yet. We will update this page when one is.</p>
                            </div>
                        )}
                    </section>}
                </div>

                {order.canCancel && (
                    <div className="border-t border-white/5 mt-6 sm:mt-8 pt-6">
                        {confirming ? (
                            <div role="alert" className="flex flex-wrap items-center gap-3">
                                <p className="text-white font-bold flex-1 min-w-[12rem]">Cancel this order?</p>
                                <button type="button" onClick={() => setConfirming(false)} className="dx-btn-ghost">Keep it</button>
                                <button type="button" onClick={cancel} disabled={busy} className="dx-btn-danger">{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
                            </div>
                        ) : <button type="button" onClick={() => setConfirming(true)} className="dx-btn-ghost">Cancel order</button>}
                    </div>
                )}
            </div>

            <div className="space-y-6">
                <ReviewCard order={order} onSent={refresh} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <section aria-labelledby="track-items" className="dx-card p-5 sm:p-8">
                        <h2 id="track-items" className="text-xl font-serif font-black text-white mb-4">What you ordered</h2>
                        <ul className="space-y-3 mb-5">
                            {order.orderItems.map((item, i) => (
                                <li key={item._id || i} className="flex justify-between gap-4 text-sm">
                                    <span className="text-white min-w-0 dx-break">{item.qty} × {[item.name, item.variantName, ...(item.selectedOptions || []).map((o) => o.optionName)].filter(Boolean).join(', ')}{item.notes && <span className="block text-muted">{item.notes}</span>}</span>
                                    <span className="text-muted whitespace-nowrap">Rs. {item.price * item.qty}</span>
                                </li>
                            ))}
                        </ul>
                        <dl className="space-y-1">
                            <Amount label="Food" value={order.itemsPrice} />
                            {order.discount > 0 && <Amount label={order.rewardName || 'Reward'} value={-order.discount} />}
                            <Amount label="Tax" value={order.taxPrice} />
                            {!isPickup && <Amount label={order.deliveryZoneName ? `Delivery, ${order.deliveryZoneName}` : 'Delivery'} value={order.shippingPrice} />}
                            <Amount label="Total" value={order.totalPrice} strong />
                        </dl>
                        <p className="text-sm text-muted mt-3">{methodText(order.paymentMethod)}, {paymentText(order)}</p>
                        {order.paymentStatus === 'rejected' && order.status !== 'CANCELLED' && <PaymentRetry orderId={order.orderId} note={order.paymentNote} />}
                        {order.paymentMethod === 'Online' && !order.isPaid && order.status !== 'CANCELLED' && <PayOnline className="mt-4" orderId={order.orderId} />}
                        <button type="button" disabled={busy} onClick={() => act(() => downloadReceipt(order.orderId, order.orderNumber), 'The receipt could not be downloaded')} className="dx-btn-ghost w-full mt-5">Download receipt</button>
                    </section>
                    <section aria-labelledby="track-steps" className="dx-card p-5 sm:p-8">
                        <h2 id="track-steps" className="text-xl font-serif font-black text-white mb-4">So far</h2>
                        <OrderProgress timeline={order.timeline} order={order} />
                    </section>
                </div>
            </div>
        </div>
    );
};

export default TrackOrderPage;
