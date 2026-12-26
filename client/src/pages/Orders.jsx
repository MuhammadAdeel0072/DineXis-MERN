import React, { useEffect, useState } from 'react';
import { getMyOrders, cancelOrder } from '../services/orderService';
import { Link } from 'react-router-dom';
import { ShoppingBag, Clock, ChevronRight, Package, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSocket } from '../context/SocketContext';
import OrderDetailModal from '../components/OrderDetailModal';
import NextDeliveryBanner from '../components/NextDeliveryBanner';
import { statusLabel } from '../utils/statusLabel';

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const { siteUpdate } = useSocket();

  const handleCancel = async (order) => {
    if (cancellingId) return;
    setCancellingId(order._id);
    try {
      await cancelOrder(order._id);
      toast.success('Your order was cancelled');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not cancel this order');
    } finally {
      setCancellingId(null);
      setConfirmingId(null);
      setReloadKey((k) => k + 1);
    }
  };

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        setLoading(true);
        setLoadError(false);
        const data = await getMyOrders();
        const allOrders = data.orders || data || [];
        // Finished orders are on the order history page.
        const activeOrders = allOrders.filter(order => !['DELIVERED', 'CANCELLED'].includes(order.status));
        setOrders(activeOrders);
      } catch (err) {
        console.error('Failed to load orders:', err);
        toast.error('Failed to load orders');
        setOrders([]);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    fetchOrders();
  }, [siteUpdate, reloadKey]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'DELIVERED':        return 'dx-badge-success';
      case 'ARRIVED':          return 'dx-badge-info';
      case 'PICKED_UP':        return 'dx-badge-info';
      case 'ACCEPTED':         return 'dx-badge-success';
      case 'ASSIGNED':         return 'dx-badge-info';
      case 'READY_FOR_DELIVERY': return 'dx-badge-warning';
      case 'PREPARING':        return 'dx-badge-info';
      case 'RECEIVED':         return 'text-indigo-400 bg-indigo-400/10 border-indigo-400/20';
      case 'SCHEDULED':        return 'dx-badge';
      case 'PENDING':          return 'dx-badge-info';
      case 'DELIVERY_FAILED':
      case 'CANCELLED':        return 'dx-badge-error';
      default:                 return 'dx-badge';
    }
  };

  const handleViewDetails = (order) => {
    setSelectedOrder(order);
    setIsModalOpen(true);
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 max-w-6xl">
      <div className="mb-8 sm:mb-12">
        <h1 className="text-4xl sm:text-5xl font-serif font-bold text-white mb-2">My Orders</h1>
        <p className="text-gold/60 font-medium tracking-widest uppercase text-xs">Active Orders - Track Your Status</p>
      </div>


      <NextDeliveryBanner />

      {loading ? (
        <div role="status" aria-busy="true" aria-label="Loading orders" className="space-y-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} aria-hidden="true" className="dx-skeleton h-32 border border-white/5" />
          ))}
        </div>
      ) : loadError ? (
        <div role="alert" className="dx-empty">
          <p className="text-xl text-white font-serif mb-3">Could not load your orders</p>
          <p className="mb-6">Check your connection and try again.</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="dx-btn-primary">Retry</button>
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white/[0.02] border border-white/5 p-8 sm:p-20 rounded-[2rem] sm:rounded-[3rem] text-center backdrop-blur-xl">
          <div className="w-20 h-20 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <Package className="w-10 h-10 text-gold/40" />
          </div>
          <p className="text-xl text-white font-serif mb-3">No active orders</p>
          <p className="text-muted mb-6">When you place an order, you can track it here.</p>
          <Link to="/menu" className="dx-btn-primary">
            Browse the menu
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {orders.map((order) => (
            <div key={order._id} className="bg-white/[0.02] hover:bg-white/[0.04] border border-white/5 hover:border-gold/20 rounded-[1.75rem] sm:rounded-[2.5rem] p-5 sm:p-6 flex flex-col sm:flex-row min-w-0 items-start sm:items-center gap-6 transition-all duration-300 group">
              {/* Item thumbnails */}
              <div className="flex flex-wrap gap-2 shrink-0 max-w-full">
                {order.orderItems.slice(0, 3).map((item, idx) => (
                  <div key={idx} className="w-14 h-14 rounded-2xl overflow-hidden border border-white/10 shrink-0">
                    <img src={item.image} alt={item.name} className="w-full h-full object-cover shadow-lg" />
                  </div>
                ))}
                {order.orderItems.length > 3 && (
                  <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-xs text-muted font-black shrink-0 shadow-lg">
                    +{order.orderItems.length - 3}
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0 w-full">
                <div className="flex flex-wrap items-center gap-3 mb-2">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-gold/50">Order Number</span>
                  <h3 className="text-lg font-bold text-white dx-break">#{order.orderNumber || order._id.slice(-8).toUpperCase()}</h3>
                  <div className={`px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-wide text-center ${getStatusColor(order.status)}`}>
                    {statusLabel(order.status, order)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-muted" />
                    {new Date(order.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5 text-muted" />
                    {order.orderItems.length} Items
                  </span>
                  <span className="font-bold text-white">
                    Total: <span className="text-gold ml-1">Rs. {order.totalPrice?.toFixed(0)}</span>
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  aria-label={`View details for order ${order.orderNumber || order._id.slice(-8).toUpperCase()}`}
                  onClick={() => handleViewDetails(order)}
                  className="flex-shrink-0 min-h-[48px] flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 px-6 py-3.5 rounded-2xl font-bold text-sm transition-all group/btn"
                >
                  <Info className="w-4 h-4" /> Details
                </button>
                <Link
                  to={`/track/${order._id}`}
                  className="flex-shrink-0 min-h-[48px] flex items-center justify-center gap-2 bg-gold hover:opacity-90 text-charcoal px-6 py-3.5 rounded-2xl font-bold text-sm transition-all group/btn"
                >
                  Track Order <ChevronRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                </Link>
                {order.status === 'PENDING' && (confirmingId === order._id ? (
                  <div role="alert" className="flex flex-col gap-2">
                    <p className="text-sm text-white font-bold text-center">Cancel this order?</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setConfirmingId(null)} className="dx-btn-ghost flex-1">Keep</button>
                      <button type="button" disabled={cancellingId === order._id} onClick={() => handleCancel(order)} className="dx-btn flex-1 bg-crimson text-white hover:opacity-90 disabled:opacity-50">
                        {cancellingId === order._id ? 'Cancelling…' : 'Cancel it'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmingId(order._id)} className="dx-btn-ghost min-h-[48px]">Cancel order</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      <OrderDetailModal 
        order={selectedOrder}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
};

export default Orders;

