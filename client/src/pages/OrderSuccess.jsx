import { useEffect, useState, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle, ArrowRight, Home, Clock, CreditCard, Hash } from 'lucide-react';
import { getOrderById } from '../services/orderService';
import OnlinePaymentStatus from '../components/OnlinePaymentStatus';
import { statusLabel } from '../utils/statusLabel';

const OrderSuccess = () => {
    const location = useLocation();
    const orderId = new URLSearchParams(location.search).get('id');
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(Boolean(orderId));
    const [loadError, setLoadError] = useState(false);

    const fetchOrder = useCallback(async () => {
        if (!orderId) return;
        try {
            setLoading(true);
            setLoadError(false);
            setOrder(await getOrderById(orderId));
        } catch {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [orderId]);

    useEffect(() => { fetchOrder(); }, [fetchOrder]);

    const getETA = () => {
        if (order?.estimatedDeliveryTime) {
            const clock = (date) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return `${clock(order.estimatedFrom || order.estimatedDeliveryTime)} to ${clock(order.estimatedDeliveryTime)}`;
        }
        return order?.orderType === 'pickup' ? 'We will tell you when it is ready' : 'We will tell you when it is on its way';
    };

    if (loading) {
        return (
            <div role="status" aria-label="Loading your order confirmation" className="container mx-auto px-4 py-12 sm:py-20 max-w-3xl space-y-6">
                <div className="dx-skeleton h-24 w-24 rounded-full mx-auto" />
                <div className="dx-skeleton h-10 w-2/3 mx-auto" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-32" />)}
                </div>
                <p className="text-center dx-help">Loading your order confirmation…</p>
            </div>
        );
    }

    if (order?.paymentMethod === 'Online' && !order.isPaid) {
        return (
            <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-20 flex flex-col items-center">
                <OnlinePaymentStatus key={order.orderId} order={order} cancelled={new URLSearchParams(location.search).has('cancelled')} onPaid={fetchOrder} />
                <Link to="/orders" className="dx-btn-ghost mt-8">View my orders</Link>
            </div>
        );
    }

    const cards = [
        { icon: Clock, label: order?.orderType === 'pickup' ? 'Ready to collect' : 'Expected arrival', value: getETA() },
        {
            icon: CreditCard,
            label: 'Total amount',
            value: order?.totalPrice != null ? `Rs. ${order.totalPrice.toFixed(0)}` : 'See your orders',
        },
        {
            icon: Hash,
            label: 'Order number',
            value: order?.orderNumber ? `#${order.orderNumber}` : 'See your orders',
        },
    ];

    return (
        <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-20 max-w-5xl flex flex-col items-center">
            <div className="bg-gold/10 p-6 sm:p-10 rounded-full border border-gold/20 mb-8 sm:mb-10">
                <CheckCircle className="w-14 h-14 sm:w-20 sm:h-20 text-gold" aria-hidden="true" />
            </div>

            <div className="text-center max-w-2xl pb-10 mb-10 border-b border-white/5">
                <h1 className="text-4xl sm:text-5xl font-serif font-black mb-4 text-white tracking-tight">
                    Order placed
                </h1>
                <p className="text-lg text-muted leading-relaxed" role="status">
                    {order?.paymentStatus === 'pending' ? 'Thank you. We are checking your payment, then the kitchen starts.' : 'Thank you. Your order is with the restaurant.'}
                </p>
                {order?.status && (
                    <p className="mt-4">
                        <span className="dx-badge dx-badge-success">Status: {statusLabel(order.status, order)}</span>
                    </p>
                )}
            </div>

            {loadError && (
                <div role="alert" className="dx-alert-error w-full max-w-2xl mb-8">
                    <p className="flex-1">
                        Your order was placed, but we could not load its details here.
                        You can still see it under your orders.
                    </p>
                    <button type="button" onClick={fetchOrder} className="dx-btn-ghost shrink-0">Retry</button>
                </div>
            )}

            {!orderId && (
                <div role="alert" className="dx-alert-error w-full max-w-2xl mb-8">
                    <p>No order number was included in this link, so we cannot show its details here. Your orders page has everything.</p>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 w-full mb-12">
                {cards.map((card) => {
                    const Icon = card.icon;
                    return (
                    <div key={card.label} className="dx-card p-6 flex flex-col items-center text-center">
                        <div className="w-11 h-11 bg-white/5 rounded-2xl flex items-center justify-center mb-3">
                            <Icon className="w-5 h-5 text-gold" aria-hidden="true" />
                        </div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-1">{card.label}</p>
                        <p className="text-lg font-serif font-bold text-white dx-break">{card.value}</p>
                    </div>
                    );
                })}
            </div>

            <div className="flex flex-col sm:flex-row gap-4 justify-center items-stretch sm:items-center w-full sm:w-auto">
                {orderId ? (
                    <Link to={`/track/${orderId}`} className="dx-btn-primary px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest">
                        Track my order
                        <ArrowRight className="w-5 h-5" aria-hidden="true" />
                    </Link>
                ) : (
                    <Link to="/orders" className="dx-btn-primary px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest">
                        View my orders
                        <ArrowRight className="w-5 h-5" aria-hidden="true" />
                    </Link>
                )}
                <Link to="/" className="dx-btn-ghost px-8 py-4 min-h-[52px] w-full sm:w-auto uppercase tracking-widest">
                    <Home className="w-4 h-4" aria-hidden="true" />
                    Go to home
                </Link>
            </div>
        </div>
    );
};

export default OrderSuccess;
