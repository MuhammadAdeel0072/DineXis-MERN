import React, { useState, useEffect } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { Clock, Truck, PackageCheck, ChevronDown, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const OrderManagement = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  useEffect(() => {
    fetchOrders();

    // Listen for real-time order updates. Named handlers so cleanup does
    // not unregister other components' listeners (bare socket.off() did).
    const handleIncoming = (order) => {
      setOrders(prev => (prev.some(o => o._id === order._id) ? prev : [order, ...prev]));
    };
    socket.on('orderUpdate', fetchOrders);
    socket.on('incomingOrder', handleIncoming);

    return () => {
      socket.off('orderUpdate', fetchOrders);
      socket.off('incomingOrder', handleIncoming);
    };
  }, []);

  const fetchOrders = async () => {
    try {
      const { data } = await api.get('/orders');
      setOrders(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      console.error('Failed to fetch orders', err);
      setError(err.response?.data?.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  };

  const updateStatus = async (orderId, status) => {
    if (updatingId) return; // prevent duplicate submits while one is in flight
    // Cancelling is destructive for the customer: confirm first.
    if (status === 'cancelled' && !window.confirm('Cancel this order? The customer will see it as cancelled.')) return;
    setUpdatingId(orderId);
    const loadingToast = toast.loading('Updating order status...');
    try {
      await api.put(`/orders/${orderId}/status`, { status });
      toast.dismiss(loadingToast);
      toast.success(`Order status updated to ${status.replace(/-/g, ' ')} ✅`);
      fetchOrders();
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'Failed to update status ❌');
      console.error('Failed to update status', error);
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredOrders = filter === 'all' 
    ? orders 
    : orders.filter(order => order.status === filter);

  useEffect(() => {
    setPage(1);
  }, [filter, limit, orders.length]);

  const totalRecords = filteredOrders.length;
  const totalPages = Math.ceil(totalRecords / limit) || 1;
  const currentOrders = filteredOrders.slice((page - 1) * limit, page * limit);

  const stats = {
    pending: orders.filter(o => ['PENDING','RECEIVED'].includes(o.status)).length,
    preparing: orders.filter(o => o.status === 'PREPARING').length,
    dispatched: orders.filter(o => ['OUT_FOR_DELIVERY','DISPATCHED','PICKED_UP'].includes(o.status)).length,
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 md:space-y-10"
    >
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Order <span className="text-gold">History</span></h1>
          <p className="text-muted mt-2 text-sm">Track orders and move each one to its next stage.</p>
        </div>
        
        <div className="flex flex-wrap gap-2 bg-white/5 p-1.5 rounded-2xl border border-white/5 w-full lg:w-auto max-w-full">
          {[['all','All'],['PENDING','Placed'],['PREPARING','Preparing'],['OUT_FOR_DELIVERY','Out for Delivery'],['DELIVERED','Delivered']].map(([s,label]) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
              className={`min-h-[44px] px-3 sm:px-4 md:px-5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider sm:tracking-widest transition-all whitespace-nowrap flex-1 basis-[calc(50%-0.25rem)] sm:basis-auto lg:flex-none ${
                filter === s ? 'bg-gold text-charcoal shadow-lg' : 'text-muted hover:text-soft-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{error}</p>
          <button type="button" onClick={() => { setLoading(true); fetchOrders(); }} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-8">
        {[
          { label: 'New Orders', value: stats.pending, icon: Clock, color: 'text-gold' },
          { label: 'Cooking', value: stats.preparing, icon: PackageCheck, color: 'text-orange-400' },
          { label: 'Out for Delivery', value: stats.dispatched, icon: Truck, color: 'text-blue-400' },
        ].map((item, idx) => (
          <div key={idx} className="glass p-5 md:p-6 rounded-2xl border border-white/5 flex items-center gap-4 md:gap-5 min-w-0">
            <div className={`p-3 md:p-4 shrink-0 rounded-xl bg-white/5 ${item.color}`}>
              <item.icon className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-muted text-xs font-bold uppercase tracking-widest break-words">{item.label}</p>
              <p className="text-2xl font-bold text-soft-white">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="glass rounded-[32px] border border-white/5 overflow-hidden shadow-2xl">
        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Orders, with status and status-change action</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                <th scope="col" className="text-left py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Customer & Order ID</th>
                <th scope="col" className="text-left py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Total Price</th>
                <th scope="col" className="text-left py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Order Status</th>
                <th scope="col" className="text-right py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr><td colSpan="4" className="px-8 py-10"><div role="status" aria-label="Loading orders" className="space-y-3"><div className="dx-skeleton h-14" /><div className="dx-skeleton h-14" /><span className="sr-only">Loading orders…</span></div></td></tr>
              ) : filteredOrders.length === 0 ? (
                <tr><td colSpan="4" className="dx-empty">{error ? 'Orders could not be loaded.' : 'No orders currently in this state.'}</td></tr>
              ) : (
                <AnimatePresence mode="popLayout">
                  {currentOrders.map((order) => (
                    <motion.tr 
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      key={order._id} 
                      className="hover:bg-white/[0.02] transition-colors group"
                    >
                      <td className="px-4 sm:px-8 py-6 sm:py-8">
                        <div>
                          <p className="font-bold text-soft-white text-base sm:text-lg break-words">#{order.orderNumber || order._id.slice(-6).toUpperCase()}</p>
                          <p className="text-soft-white/40 text-xs sm:text-sm mt-1 break-words">{order.user?.firstName} {order.user?.lastName || 'Guest'}</p>
                          <p className="text-xs text-muted mt-2">{new Date(order.createdAt).toLocaleString()}</p>
                        </div>
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8 font-serif font-bold text-soft-white text-base sm:text-lg whitespace-nowrap">
                        Rs. {(order.totalPrice ?? 0).toLocaleString()}
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8">
                        <span className={`dx-badge ${
                          order.status === 'DELIVERED' ? 'dx-badge-success' :
                          ['OUT_FOR_DELIVERY','DISPATCHED','PICKED_UP','ARRIVED'].includes(order.status) ? 'dx-badge-info' :
                          order.status === 'PREPARING' ? 'dx-badge-warning' :
                          order.status === 'CANCELLED' ? 'dx-badge-error' :
                          'dx-badge-gold'
                        }`}>
                          {String(order.status ?? 'unknown').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8 text-right">
                        <div className="flex justify-end gap-2">
                          <select
                            aria-label={`Change status of order ${order.orderNumber || order._id.slice(-6).toUpperCase()}`}
                            disabled={updatingId === order._id}
                            className="min-h-[44px] max-w-full bg-charcoal border border-white/10 rounded-xl px-3 sm:px-4 py-2 text-xs font-bold text-soft-white focus:outline-none focus:border-gold/50 transition-all cursor-pointer hover:bg-white/5 disabled:opacity-50 disabled:cursor-wait [&>option]:bg-black [&>option]:text-white"
                            value={order.status}
                            onChange={(e) => updateStatus(order._id, e.target.value)}
                          >
                            <option value="PENDING">Placed</option>
                            <option value="PREPARING">Preparing</option>
                            <option value="READY_FOR_DELIVERY">Ready</option>
                            <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                            <option value="DELIVERED">Delivered</option>
                            <option value="CANCELLED">Cancel</option>
                          </select>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              )}
            </tbody>
          </table>
        </div>
        
        {/* Pagination */}
        {totalRecords > 0 && (
          <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center sm:justify-between px-4 sm:px-6 py-4 border-t border-white/5 gap-4 bg-[#1A1A1A]">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest">Show</span>
              <div className="relative group">
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gold/60 pointer-events-none" />
                <select
                  aria-label="Orders per page"
                  value={limit} 
                  onChange={e => setLimit(Number(e.target.value))}
                  className="min-h-[44px] bg-charcoal border border-white/10 rounded-lg pl-3 pr-8 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-gold/40 hover:border-white/20 transition-all cursor-pointer appearance-none"
                >
                  {[5, 10, 25, 50].map(size => (
                    <option key={size} value={size} className="bg-black text-white">{size}</option>
                  ))}
                </select>
              </div>
              <span className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest">entries</span>
            </div>
            
            <div className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest text-center break-words">
              Showing {Math.min((page - 1) * limit + 1, totalRecords)}–{Math.min(page * limit, totalRecords)} of <span className="text-white">{totalRecords}</span> entries
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1">
              <button 
                disabled={page <= 1} 
                onClick={() => setPage(p => p - 1)}
                className="flex items-center justify-center min-h-[44px] px-3 rounded-lg border border-white/10 text-[11px] font-bold uppercase tracking-wider text-soft-white/70 hover:bg-white/5 disabled:opacity-20 disabled:hover:bg-transparent transition-all"
              >
                Prev
              </button>
              
              <div className="flex flex-wrap items-center justify-center px-1 sm:px-2 gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => {
                  if (
                    pageNum === 1 || 
                    pageNum === totalPages || 
                    (pageNum >= page - 1 && pageNum <= page + 1)
                  ) {
                    return (
                      <button
                        key={pageNum}
                        onClick={() => setPage(pageNum)}
                        className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-xs font-bold transition-all ${
                          pageNum === page 
                            ? 'bg-gold text-charcoal' 
                            : 'text-soft-white/60 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  } else if (
                    pageNum === page - 2 || 
                    pageNum === page + 2
                  ) {
                    return <span key={pageNum} className="text-soft-white/30 text-xs px-1">...</span>;
                  }
                  return null;
                })}
              </div>

              <button 
                disabled={page >= totalPages} 
                onClick={() => setPage(p => p + 1)}
                className="flex items-center justify-center min-h-[44px] px-3 rounded-lg border border-white/10 text-[11px] font-bold uppercase tracking-wider text-soft-white/70 hover:bg-white/5 disabled:opacity-20 disabled:hover:bg-transparent transition-all"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default OrderManagement;
