import React, { useState, useEffect } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import {
  Calendar, Clock, Search, Phone, Eye,
  MapPin, Settings, Pause, Play, X,
  CheckCircle, AlertCircle, RefreshCw, Edit3
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const SubscriptionManagement = () => {
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modals
  const [selectedSub, setSelectedSub] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  
  // Edit Form State
  const [editForm, setEditForm] = useState({
    duration: '',
    status: '',
    mealsPerDay: 1,
    deliveryTime: '',
    remainingDays: 0,
    endDate: '',
    deliveryDays: []
  });

  useEffect(() => {
    fetchSubscriptions();
    
    // Real-time updates
    socket.on('subscription_updated', (updatedSub) => {
      setSubscriptions(prev => prev.map(s => s._id === updatedSub._id ? updatedSub : s));
    });
    
    socket.on('subscription_created', (newSub) => {
      setSubscriptions(prev => [newSub, ...prev]);
    });
    
    return () => {
      socket.off('subscription_updated');
      socket.off('subscription_created');
    };
  }, []);

  const fetchSubscriptions = async () => {
    setRefreshing(true);
    setLoadError('');
    try {
      const { data } = await api.get('/subscriptions/admin/all');
      setSubscriptions(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch plans', error);
      setLoadError('Meal plans could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleStatusUpdate = async (id, status, reason = '') => {
    if (busy) return;
    const name = selectedSub?.customerName || 'this customer';
    if (status === 'PAUSED' && !window.confirm(`Pause the meal plan for ${name}? Deliveries will stop until you resume it.`)) return;
    if (status === 'CANCELLED' && !window.confirm(`Cancel the meal plan for ${name}? This stops all future deliveries.`)) return;
    setBusy(true);
    const loadingToast = toast.loading('Updating plan...');
    try {
      let endpoint = `/subscriptions/admin/${id}`;
      let method = 'put';
      let payload = { status };

      if (status === 'PAUSED') endpoint = `/subscriptions/${id}/pause`;
      if (status === 'ACTIVE') endpoint = `/subscriptions/${id}/resume`;
      if (status === 'CANCELLED') {
        endpoint = `/subscriptions/${id}/cancel`;
        payload = { reason };
      }

      const { data } = await api[method](endpoint, payload);
      toast.success(
        status === 'PAUSED' ? `Plan paused for ${name}.`
          : status === 'ACTIVE' ? `Plan resumed for ${name}.`
          : 'Plan updated.',
        { id: loadingToast }
      );
      // Keep the open detail view in sync instead of showing stale status.
      if (data && data._id) setSelectedSub(data);
      fetchSubscriptions();
      setIsEditModalOpen(false);
    } catch (error) {
      toast.error(error.response?.data?.message || 'The plan could not be updated. Try again.', { id: loadingToast });
    } finally {
      setBusy(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const errors = {};
    if (!editForm.deliveryTime) errors.deliveryTime = 'Choose a delivery time.';
    if (!Number.isFinite(editForm.mealsPerDay) || editForm.mealsPerDay < 1 || editForm.mealsPerDay > 5) {
      errors.mealsPerDay = 'Meals per day must be between 1 and 5.';
    }
    if (!Number.isFinite(editForm.remainingDays) || editForm.remainingDays < 0) {
      errors.remainingDays = 'Days left cannot be negative.';
    }
    if (!editForm.deliveryDays.length) errors.deliveryDays = 'Choose at least one delivery day.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      toast.error('Please fix the highlighted fields.');
      return;
    }
    if (editForm.status === 'CANCELLED' && selectedSub.status !== 'CANCELLED' &&
        !window.confirm(`Cancel the meal plan for ${selectedSub.customerName || 'this customer'}? This stops all future deliveries.`)) {
      return;
    }
    setBusy(true);
    const loadingToast = toast.loading('Saving plan changes...');
    try {
      const { data } = await api.put(`/subscriptions/admin/${selectedSub._id}`, editForm);
      toast.success('Meal plan updated.', { id: loadingToast });
      if (data && data._id) setSelectedSub(data);
      fetchSubscriptions();
      setIsEditModalOpen(false);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Changes could not be saved. Your entries are kept — try again.', { id: loadingToast });
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (sub) => {
    setSelectedSub(sub);
    setEditForm({
      duration: sub.duration,
      status: sub.status,
      mealsPerDay: sub.mealsPerDay,
      deliveryTime: sub.deliveryTime,
      remainingDays: sub.remainingDays,
      endDate: sub.endDate ? new Date(sub.endDate).toISOString().split('T')[0] : '',
      deliveryDays: sub.deliveryDays || []
    });
    setFieldErrors({});
    setIsEditModalOpen(true);
  };

  useEffect(() => {
    if (!isDetailModalOpen && !isEditModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || busy) return;
      if (isEditModalOpen) setIsEditModalOpen(false);
      else setIsDetailModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isDetailModalOpen, isEditModalOpen, busy]);

  const filteredSubs = subscriptions.filter(sub => {
    const matchesFilter = filter === 'all' || sub.status === filter;
    const matchesSearch = 
      sub.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
      sub.phone?.includes(searchTerm) ||
      sub.email?.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const stats = {
    active: subscriptions.filter(s => s.status === 'ACTIVE').length,
    paused: subscriptions.filter(s => s.status === 'PAUSED').length,
    expiring: subscriptions.filter(s => s.status === 'ACTIVE' && s.remainingDays <= 3).length
  };

  const statusColors = {
    ACTIVE: 'dx-badge dx-badge-success',
    PAUSED: 'dx-badge dx-badge-warning',
    CANCELLED: 'dx-badge dx-badge-error',
    COMPLETED: 'dx-badge dx-badge-info',
    EXPIRED: 'dx-badge',
    PENDING: 'dx-badge dx-badge-gold'
  };

  const getStatusText = (status) => {
    switch (status) {
        case 'ACTIVE': return 'Active';
        case 'PAUSED': return 'Paused';
        case 'CANCELLED': return 'Cancelled';
        case 'COMPLETED': return 'Completed';
        case 'EXPIRED': return 'Expired';
        case 'PENDING': return 'Pending payment';
        default: return status;
    }
  };

  return (
    <div className="space-y-6 md:space-y-10">
      {/* Header Section */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-8">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Meal Plan <span className="text-gold">Management</span></h1>
          <p className="text-muted mt-2 text-sm">Customer meal plans, delivery schedules and payments.</p>
        </div>
        
        <div className="flex flex-wrap gap-2 bg-white/5 p-1.5 rounded-2xl border border-white/5 w-full lg:w-auto max-w-full" role="group" aria-label="Filter plans by status">
          {['all', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'].map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
              className={`min-h-[44px] px-3 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider sm:tracking-widest transition-all whitespace-nowrap flex-1 basis-[calc(50%-0.25rem)] sm:basis-auto lg:flex-none ${
                filter === s ? 'bg-gold text-charcoal shadow-[0_0_20px_rgba(212,175,55,0.3)]' : 'text-muted hover:text-soft-white hover:bg-white/5'
              }`}
            >
              {s === 'all' ? 'All' : getStatusText(s)}
            </button>
          ))}
        </div>
      </header>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-8">
        {[
          { label: 'Active Plans', value: stats.active, icon: CheckCircle, color: 'text-green-400', bg: 'bg-green-400/10' },
          { label: 'Paused Plans', value: stats.paused, icon: Pause, color: 'text-orange-400', bg: 'bg-orange-400/10' },
          { label: 'Ending Soon', value: stats.expiring, icon: AlertCircle, color: 'text-crimson', bg: 'bg-crimson/10' },
        ].map((item, idx) => (
          <div key={idx} className="glass p-5 md:p-8 rounded-[2rem] border border-white/5 flex items-center gap-4 md:gap-6 group hover:border-white/10 transition-all shadow-xl min-w-0">
            <div className={`p-3 md:p-5 shrink-0 rounded-2xl ${item.bg} ${item.color} group-hover:scale-110 transition-transform duration-500`}>
              <item.icon className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-muted text-xs font-black uppercase tracking-widest mb-1 break-words">{item.label}</p>
              <p className="text-2xl md:text-3xl font-black text-soft-white break-words">{loading ? '—' : item.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search & Actions */}
      <div className="flex flex-col sm:flex-row gap-3 md:gap-6">
        <div className="flex-1 relative group w-full md:max-w-md min-w-0">
          <label htmlFor="plan-search" className="sr-only">Search plans by customer, phone or email</label>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gold" aria-hidden="true" />
          <input
            id="plan-search"
            type="search"
            placeholder="Search by customer, phone or email…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="dx-input !pl-12 !rounded-2xl"
          />
        </div>
        <button
          type="button"
          onClick={fetchSubscriptions}
          disabled={refreshing}
          aria-busy={refreshing || undefined}
          aria-label="Refresh meal plan list"
          className="dx-btn-ghost shrink-0 w-full sm:w-auto"
        >
          <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {loadError && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1 text-sm">{loadError}</p>
          <button type="button" onClick={fetchSubscriptions} className="dx-btn-ghost shrink-0">
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {/* Table Section */}
      <div className="glass rounded-[2.5rem] border border-white/5 overflow-hidden shadow-2xl relative">
        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse min-w-[900px] lg:min-w-[1100px]">
            <caption className="sr-only">Customer meal plans</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold">Customer</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold">Plan</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold text-center">Days left</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold">Schedule</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold">Payment</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold">Status</th>
                <th scope="col" className="py-4 sm:py-6 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] text-gold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan="7" className="px-8 py-10">
                    <div role="status" aria-label="Loading meal plans" className="space-y-3">
                      <div className="dx-skeleton h-16" />
                      <div className="dx-skeleton h-16" />
                      <span className="sr-only">Loading meal plans…</span>
                    </div>
                  </td>
                </tr>
              ) : filteredSubs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="dx-empty">
                    <Calendar className="w-12 h-12 text-muted mx-auto mb-4" aria-hidden="true" />
                    <p className="font-bold text-soft-white">
                      {loadError ? 'Meal plans could not be loaded' : searchTerm || filter !== 'all' ? 'No plans match your search or filter' : 'No meal plans yet'}
                    </p>
                    <p className="text-sm mt-2">
                      {loadError ? 'Use “Try again” above to reload.' : searchTerm || filter !== 'all' ? 'Try a different search, or clear the filter.' : 'When customers buy a meal plan, it will appear here.'}
                    </p>
                    {(searchTerm || filter !== 'all') && !loadError && (
                      <button type="button" onClick={() => { setSearchTerm(''); setFilter('all'); }} className="dx-btn-ghost mt-5">
                        Clear search and filter
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                <AnimatePresence mode="popLayout">
                  {filteredSubs.map((sub) => (
                    <motion.tr 
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      key={sub._id} 
                      className="hover:bg-white/[0.02] transition-colors group cursor-pointer"
                      onClick={() => {
                        setSelectedSub(sub);
                        setIsDetailModalOpen(true);
                      }}
                    >
                      <td className="px-4 sm:px-6 py-4 sm:py-6">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 shrink-0 rounded-xl bg-gold/10 flex items-center justify-center text-gold border border-gold/20 font-black text-lg shadow-inner">
                            {sub.customerName?.[0] || 'C'}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-soft-white text-base leading-tight break-words">{sub.customerName}</p>
                            <p className="text-muted text-xs mt-1 font-medium break-all">{sub.phone}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6">
                        <div>
                          <p className="text-soft-white font-bold text-sm tracking-tight break-words">{sub.duration} Plan</p>
                          <p className="text-gold text-xs mt-1 font-black uppercase tracking-widest">{sub.mealsPerDay} meals / day</p>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6 text-center">
                        <div className={`inline-flex flex-col items-center justify-center w-14 h-14 rounded-2xl border ${sub.remainingDays <= 3 ? 'border-crimson/30 bg-crimson/5' : 'border-white/10 bg-white/5 shadow-inner'}`}>
                          <span className={`text-xl font-black ${sub.remainingDays <= 3 ? 'text-crimson' : 'text-soft-white'}`}>{sub.remainingDays}</span>
                          <span className="text-[10px] font-black uppercase tracking-widest text-muted">Days</span>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2 text-soft-white/70 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
                            {sub.deliveryTime}
                          </div>
                          <div className="flex gap-1">
                            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => {
                              const isActive = sub.deliveryDays?.includes(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]);
                              const dayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i];
                              return (
                                <span key={i} title={`${dayName}: ${isActive ? 'delivery day' : 'no delivery'}`} className={`w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-black border ${isActive ? 'bg-gold/20 text-gold border-gold/30' : 'bg-white/5 text-muted border-white/10'}`}>
                                  <span aria-hidden="true">{day}</span>
                                  <span className="sr-only">{dayName} {isActive ? 'delivery' : 'no delivery'}</span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6">
                        <span className={sub.paymentStatus === 'PAID' ? 'dx-badge dx-badge-success' : 'dx-badge dx-badge-warning'}>
                          {sub.paymentStatus === 'PAID' ? 'Paid' : sub.paymentStatus === 'FAILED' ? 'Payment failed' : 'Unpaid'}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6">
                        <span className={statusColors[sub.status] || 'dx-badge'}>
                          {getStatusText(sub.status)}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 sm:py-6 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => { setSelectedSub(sub); setIsDetailModalOpen(true); }}
                            aria-label={`View meal plan for ${sub.customerName || 'customer'}`}
                            className="dx-btn-ghost !px-4 text-xs uppercase tracking-widest"
                          >
                            <Eye className="w-4 h-4" aria-hidden="true" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(sub)}
                            aria-label={`Edit meal plan for ${sub.customerName || 'customer'}`}
                            className="dx-btn-ghost !px-4 text-xs uppercase tracking-widest hover:!bg-gold hover:!text-charcoal"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal */}
      <AnimatePresence>
        {isDetailModalOpen && selectedSub && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-xl">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="plan-detail-title"
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-charcoal border border-white/10 rounded-[2rem] sm:rounded-[3rem] w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="p-5 sm:p-10 shrink-0 border-b border-white/5 flex items-center justify-between gap-3 sm:gap-4 bg-white/[0.02]">
                <div className="flex items-center gap-3 sm:gap-6 min-w-0">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-[1.5rem] bg-gold/10 flex items-center justify-center text-gold border border-gold/20 font-black text-xl sm:text-2xl shadow-inner">
                    {selectedSub.customerName?.[0]}
                  </div>
                  <div className="min-w-0">
                    <h2 id="plan-detail-title" className="text-xl sm:text-3xl font-serif font-black text-soft-white break-words">{selectedSub.customerName}</h2>
                    <p className="text-muted text-xs font-black uppercase tracking-[0.14em] sm:tracking-[0.2em] mt-1 break-words">Plan reference: {selectedSub._id.slice(-6).toUpperCase()} · {getStatusText(selectedSub.status)}</p>
                  </div>
                </div>
                <button type="button" onClick={() => setIsDetailModalOpen(false)} aria-label="Close plan details" className="btn-close-gold shrink-0">
                  <X className="w-6 h-6" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-10 space-y-8 sm:space-y-10">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
                  <div className="space-y-8">
                    <section>
                      <h3 className="text-xs font-black uppercase tracking-[0.3em] text-gold mb-6 flex items-center gap-3">
                        <span className="w-1.5 h-4 bg-gold rounded-full"></span>
                        Customer Info
                      </h3>
                      <div className="bg-white/5 border border-white/5 rounded-3xl p-5 sm:p-8 space-y-6">
                        <div className="flex items-center gap-4">
                          <Phone className="w-5 h-5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-soft-white font-bold break-all">{selectedSub.phone}</p>
                            <p className="text-muted text-xs font-black uppercase tracking-widest mt-0.5">Phone</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <MapPin className="w-5 h-5 shrink-0 text-gold" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-soft-white font-bold break-words">{selectedSub.address}</p>
                            <p className="text-muted text-xs font-black uppercase tracking-widest mt-0.5">Address</p>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>

                  <div className="space-y-8">
                    <section>
                      <h3 className="text-xs font-black uppercase tracking-[0.3em] text-gold mb-6 flex items-center gap-3">
                        <span className="w-1.5 h-4 bg-gold rounded-full"></span>
                        Plan Summary
                      </h3>
                      <div className="bg-white/5 border border-white/5 rounded-3xl p-5 sm:p-8 space-y-6">
                        <div className="flex justify-between items-center gap-4 pb-4 border-b border-white/5">
                          <span className="text-muted font-bold text-xs uppercase tracking-widest">Plan Name</span>
                          <span className="text-soft-white font-black text-right break-words">{selectedSub.duration} Plan</span>
                        </div>
                        <div className="flex justify-between items-center gap-4">
                          <span className="text-muted font-bold text-xs uppercase tracking-widest">Daily Meals</span>
                          <span className="text-soft-white font-black">{selectedSub.mealsPerDay} Meals</span>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>

                <section>
                  <h3 className="text-xs font-black uppercase tracking-[0.3em] text-gold mb-6 flex items-center gap-3">
                    <span className="w-1.5 h-4 bg-gold rounded-full"></span>
                    Delivery Schedule
                  </h3>
                  <div className="grid grid-cols-2 min-[400px]:grid-cols-4 md:grid-cols-7 gap-3 sm:gap-4">
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
                      const isActive = selectedSub.deliveryDays?.includes(day);
                      return (
                        <div key={day} className={`p-4 sm:p-5 rounded-[1.5rem] border flex flex-col items-center gap-3 text-center transition-all ${isActive ? 'bg-gold/10 border-gold/30 shadow-lg' : 'bg-white/[0.02] border-white/5'}`}>
                          <span className={`text-xs font-black uppercase tracking-widest ${isActive ? 'text-gold' : 'text-muted'}`}>{day.slice(0, 3)}</span>
                          <span className="text-xs text-muted">{isActive ? 'Delivery' : 'No delivery'}</span>
                          {isActive && <div className="w-2 h-2 rounded-full bg-gold shadow-lg" aria-hidden="true"></div>}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section>
                  <h3 className="text-xs font-black uppercase tracking-[0.3em] text-gold mb-6 flex items-center gap-3">
                    <span className="w-1.5 h-4 bg-gold rounded-full"></span>
                    Activity History
                  </h3>
                  <div className="space-y-4">
                    {!selectedSub.historyLogs?.length && (
                      <p className="text-sm text-muted">No activity recorded for this plan yet.</p>
                    )}
                    {selectedSub.historyLogs?.map((log, idx) => (
                      <div key={idx} className="flex gap-3 sm:gap-6 items-start">
                        <div className="w-px h-full bg-white/5 relative min-h-[60px]">
                          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-gold/40 border border-gold/20"></div>
                        </div>
                        <div className="flex-1 min-w-0 bg-white/[0.02] border border-white/5 rounded-2xl p-4 sm:p-6 shadow-sm">
                          <div className="flex flex-col min-[400px]:flex-row justify-between items-start gap-1 mb-2">
                            <span className="text-gold font-black uppercase tracking-widest text-xs break-words">{log.action}</span>
                            <span className="text-muted text-xs font-bold">{new Date(log.date).toLocaleString()}</span>
                          </div>
                          <p className="text-muted text-sm font-medium break-words">{log.note}</p>
                          <p className="text-muted text-xs mt-2 uppercase font-black tracking-widest">By: {log.performedBy}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <div className="px-5 sm:px-10 pt-5 sm:pt-10 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-[max(2.5rem,env(safe-area-inset-bottom))] shrink-0 border-t border-white/5 bg-white/[0.02] flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                {selectedSub.status === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(selectedSub._id, 'PAUSED')}
                    disabled={busy}
                    aria-busy={busy || undefined}
                    className="dx-btn-ghost !text-warning"
                  >
                    <Pause className="w-4 h-4" aria-hidden="true" /> {busy ? 'Working…' : 'Pause plan'}
                  </button>
                ) : selectedSub.status === 'PAUSED' ? (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(selectedSub._id, 'ACTIVE')}
                    disabled={busy}
                    aria-busy={busy || undefined}
                    className="dx-btn-ghost !text-success"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" /> {busy ? 'Working…' : 'Resume plan'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => openEditModal(selectedSub)}
                  className="dx-btn-primary"
                >
                  <Edit3 className="w-4 h-4" aria-hidden="true" /> Change details
                </button>
                <button
                  type="button"
                  onClick={() => setIsDetailModalOpen(false)}
                  className="dx-btn-ghost"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Modal */}
      <AnimatePresence>
        {isEditModalOpen && selectedSub && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-2xl">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="plan-edit-title"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="bg-charcoal border border-white/10 rounded-[2rem] sm:rounded-[3rem] w-[min(36rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain shadow-2xl"
            >
              <div className="sticky top-0 z-20 bg-charcoal p-5 sm:p-8 border-b border-white/5 flex items-center justify-between gap-3">
                <h2 id="plan-edit-title" className="text-lg sm:text-xl font-serif font-black text-soft-white flex items-center gap-3 min-w-0 break-words">
                  <Settings className="w-6 h-6 text-gold" aria-hidden="true" />
                  Change plan details
                </h2>
                <button type="button" onClick={() => setIsEditModalOpen(false)} disabled={busy} aria-label="Close plan editor" className="btn-close-gold shrink-0">
                  <X className="w-6 h-6" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleEditSubmit} noValidate className="p-5 sm:p-10 space-y-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
                  <div className="space-y-3">
                    <label htmlFor="plan-duration" className="dx-label !mb-0 ml-1">Duration</label>
                    <select
                      id="plan-duration"
                      value={editForm.duration}
                      onChange={e => setEditForm({...editForm, duration: e.target.value})}
                      className="dx-input !rounded-2xl font-bold cursor-pointer [&>option]:bg-black [&>option]:text-white"
                    >
                      {['1 Week', '2 Weeks', '1 Month', '2 Months'].map(d => (
                        <option key={d} value={d} className="bg-black text-white">{d}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-3">
                    <label htmlFor="plan-status" className="dx-label !mb-0 ml-1">Plan Status</label>
                    <select
                      id="plan-status"
                      value={editForm.status}
                      onChange={e => setEditForm({...editForm, status: e.target.value})}
                      className="dx-input !rounded-2xl font-bold cursor-pointer [&>option]:bg-black [&>option]:text-white"
                    >
                      {['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'EXPIRED'].map(s => (
                        <option key={s} value={s} className="bg-black text-white">{getStatusText(s)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-3">
                    <label htmlFor="plan-meals" className="dx-label !mb-0 ml-1">Meals Per Day <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                    <input
                      id="plan-meals"
                      type="number"
                      min="1"
                      max="5"
                      required
                      aria-invalid={fieldErrors.mealsPerDay ? true : undefined}
                      aria-describedby={fieldErrors.mealsPerDay ? 'plan-meals-error' : undefined}
                      value={editForm.mealsPerDay}
                      onChange={e => setEditForm({...editForm, mealsPerDay: e.target.value === '' ? '' : parseInt(e.target.value, 10)})}
                      className="dx-input !rounded-2xl font-bold [color-scheme:dark]"
                    />
                  </div>
                  <div className="space-y-3">
                    <label htmlFor="plan-delivery-time" className="dx-label !mb-0 ml-1">Delivery Time <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                    <input
                      id="plan-delivery-time"
                      type="time"
                      required
                      aria-invalid={fieldErrors.deliveryTime ? true : undefined}
                      aria-describedby={fieldErrors.deliveryTime ? 'plan-delivery-time-error' : undefined}
                      value={editForm.deliveryTime}
                      onChange={e => setEditForm({...editForm, deliveryTime: e.target.value})}
                      className="dx-input !rounded-2xl font-bold [color-scheme:dark]"
                    />
                  </div>
                  <div className="space-y-3">
                    <label htmlFor="plan-remaining" className="dx-label !mb-0 ml-1">Days left <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                    <input
                      id="plan-remaining"
                      type="number"
                      min="0"
                      required
                      aria-invalid={fieldErrors.remainingDays ? true : undefined}
                      aria-describedby={fieldErrors.remainingDays ? 'plan-remaining-error' : undefined}
                      value={editForm.remainingDays}
                      onChange={e => setEditForm({...editForm, remainingDays: e.target.value === '' ? '' : parseInt(e.target.value, 10)})}
                      className="dx-input !rounded-2xl font-bold [color-scheme:dark]"
                    />
                  </div>
                  <div className="space-y-3">
                    <label htmlFor="plan-end-date" className="dx-label !mb-0 ml-1">Ends on <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></label>
                    <input
                      id="plan-end-date"
                      type="date"
                      value={editForm.endDate}
                      onChange={e => setEditForm({...editForm, endDate: e.target.value})}
                      className="dx-input !rounded-2xl font-bold [color-scheme:dark]"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <p id="plan-delivery-days-label" className="dx-label !mb-0 ml-1">Delivery days <span className="text-error normal-case tracking-normal">*<span className="sr-only"> (required)</span></span></p>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2" role="group" aria-labelledby="plan-delivery-days-label" aria-describedby={fieldErrors.deliveryDays ? 'plan-delivery-days-error' : undefined}>
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
                      const isActive = editForm.deliveryDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={isActive}
                          aria-label={`${day} delivery ${isActive ? 'on' : 'off'}`}
                          onClick={() => {
                            const newDays = isActive 
                              ? editForm.deliveryDays.filter(d => d !== day)
                              : [...editForm.deliveryDays, day];
                            setEditForm({...editForm, deliveryDays: newDays});
                          }}
                          className={`min-h-[44px] px-1 py-3 rounded-xl border text-xs font-black uppercase tracking-wider sm:tracking-widest transition-all ${
                            isActive ? 'bg-gold/20 border-gold/40 text-gold shadow-lg' : 'bg-white/5 border-white/10 text-muted'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(fieldErrors.mealsPerDay || fieldErrors.deliveryTime || fieldErrors.remainingDays || fieldErrors.deliveryDays) && (
                  <div role="alert" className="dx-alert-error !py-3 text-sm">
                    <ul className="list-disc pl-5 space-y-1">
                      {fieldErrors.mealsPerDay && <li id="plan-meals-error">{fieldErrors.mealsPerDay}</li>}
                      {fieldErrors.deliveryTime && <li id="plan-delivery-time-error">{fieldErrors.deliveryTime}</li>}
                      {fieldErrors.remainingDays && <li id="plan-remaining-error">{fieldErrors.remainingDays}</li>}
                      {fieldErrors.deliveryDays && <li id="plan-delivery-days-error">{fieldErrors.deliveryDays}</li>}
                    </ul>
                  </div>
                )}

                <div className="sticky bottom-0 z-20 flex flex-col-reverse sm:flex-row gap-3 -mx-5 -mb-5 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:-mx-10 sm:-mb-10 sm:px-10 bg-charcoal/95 backdrop-blur border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    disabled={busy}
                    className="dx-btn-ghost flex-1"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    aria-busy={busy || undefined}
                    className="dx-btn-primary flex-1"
                  >
                    {busy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SubscriptionManagement;
