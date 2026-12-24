import React, { useState, useEffect, useCallback } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { Calendar, Users, Phone, Check, X, Clock, Mail, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const STATUS_BADGES = {
  Pending: 'dx-badge dx-badge-warning',
  Confirmed: 'dx-badge dx-badge-success',
  Cancelled: 'dx-badge dx-badge-error',
  Completed: 'dx-badge dx-badge-info'
};

const ReservationManagement = () => {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [clearing, setClearing] = useState(false);

  const fetchReservations = useCallback(async () => {
    setLoadError('');
    try {
      const { data } = await api.get('/reservations');
      setReservations(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch reservations', error);
      setLoadError('Reservations could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReservations();
    socket.on('reservationUpdated', fetchReservations);
    return () => socket.off('reservationUpdated', fetchReservations);
  }, [fetchReservations]);

  const guestName = (res) =>
    [res.user?.firstName, res.user?.lastName].filter(Boolean).join(' ') || 'Guest';

  const updateStatus = async (res, status) => {
    if (busyId) return;
    if (status === 'Cancelled' &&
        !window.confirm(`Cancel the reservation for ${guestName(res)}? The guest will no longer have a table booked.`)) {
      return;
    }
    setBusyId(res._id);
    const loadingToast = toast.loading(status === 'Confirmed' ? 'Confirming reservation...' : 'Cancelling reservation...');
    try {
      await api.put(`/reservations/${res._id}/status`, { status });
      socket.emit('adminAction', { type: 'reservationUpdate' });
      toast.dismiss(loadingToast);
      toast.success(status === 'Confirmed'
        ? `Reservation confirmed for ${guestName(res)}.`
        : `Reservation cancelled for ${guestName(res)}.`);
      fetchReservations();
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'The reservation could not be updated. Try again.');
      console.error('Failed to update reservation', error);
    } finally {
      setBusyId(null);
    }
  };

  const clearOutdated = async () => {
    if (clearing) return;
    if (!window.confirm('Remove all outdated reservations? Past reservations will be deleted permanently and cannot be recovered.')) return;
    setClearing(true);
    try {
      const { data } = await api.delete('/reservations/outdated');
      toast.success(data?.message || 'Outdated reservations removed.');
      fetchReservations();
    } catch (error) {
      console.error('Failed to clear outdated reservations', error);
      toast.error(error.response?.data?.message || 'Outdated reservations could not be removed. Try again.');
    } finally {
      setClearing(false);
    }
  };

  const pendingCount = reservations.filter((r) => r.status === 'Pending').length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 md:space-y-10"
    >
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-5 md:gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Table <span className="text-gold">Reservations</span></h1>
          <p className="text-muted mt-2 text-sm">
            Review table bookings and confirm or cancel them.
            {!loading && !loadError && ` ${pendingCount} waiting for a decision.`}
          </p>
        </div>
        <button
          type="button"
          onClick={clearOutdated}
          disabled={clearing || loading}
          aria-busy={clearing || undefined}
          className="dx-btn-danger !bg-crimson/10 !text-crimson border border-crimson/20 hover:!bg-crimson/20 shrink-0 w-full md:w-auto"
        >
          {clearing ? 'Removing…' : 'Remove outdated'}
        </button>
      </header>

      {loadError && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1 text-sm">{loadError}</p>
          <button type="button" onClick={() => { setLoading(true); fetchReservations(); }} className="dx-btn-ghost shrink-0">
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {loading ? (
        <div role="status" aria-label="Loading reservations" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6 md:gap-8">
          {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-64" />)}
          <span className="sr-only">Loading reservations…</span>
        </div>
      ) : reservations.length === 0 && !loadError ? (
        <div className="dx-empty glass rounded-3xl border border-white/5">
          <Calendar className="w-10 h-10 mx-auto mb-4 text-muted" aria-hidden="true" />
          <p className="font-bold text-soft-white">No reservations yet</p>
          <p className="text-sm mt-2">When customers book a table, their reservation will appear here for you to confirm.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6 md:gap-8">
          <AnimatePresence>
            {reservations.map((res) => (
              <motion.article
                layout
                key={res._id}
                className={`glass rounded-[2rem] sm:rounded-3xl border ${res.status === 'Confirmed' ? 'border-gold/20' : 'border-white/5'} overflow-hidden group hover:border-gold/40 transition-all duration-500`}
              >
                <div className="p-5 sm:p-8 space-y-5 sm:space-y-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div className="w-10 h-10 sm:w-14 sm:h-14 shrink-0 rounded-xl sm:rounded-2xl bg-gold/10 flex items-center justify-center border border-gold/20">
                        <Users className="text-gold w-4 h-4 sm:w-6 sm:h-6" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-bold text-soft-white text-base sm:text-xl break-words">{guestName(res)}</h2>
                        <p className="text-muted text-xs font-bold uppercase tracking-widest">{res.numberOfGuests} guests</p>
                      </div>
                    </div>
                    <span className={`${STATUS_BADGES[res.status] || 'dx-badge'} shrink-0`}>{res.status}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <div className="flex items-center gap-2 sm:gap-3 text-muted min-w-0">
                      <Calendar className="w-4 h-4 text-gold shrink-0" aria-hidden="true" />
                      <span className="text-sm">
                        <span className="sr-only">Date: </span>
                        {res.reservationDate ? new Date(res.reservationDate).toLocaleDateString() : 'Date not set'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 text-muted min-w-0">
                      <Clock className="w-4 h-4 text-gold shrink-0" aria-hidden="true" />
                      <span className="text-sm"><span className="sr-only">Time: </span>{res.reservationTime || 'Time not set'}</span>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-white/5 space-y-3">
                    <div className="flex items-center gap-3 text-muted min-w-0">
                      <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {res.user?.email ? (
                        <a href={`mailto:${res.user.email}`} className="text-sm font-medium break-all min-w-0 hover:text-gold min-h-[44px] inline-flex items-center">{res.user.email}</a>
                      ) : (
                        <span className="text-sm font-medium">No email provided</span>
                      )}
                    </div>
                    {res.phone && (
                      <div className="flex items-center gap-3 text-muted min-w-0">
                        <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <a href={`tel:${res.phone}`} className="text-sm font-medium break-all min-w-0 hover:text-gold min-h-[44px] inline-flex items-center">{res.phone}</a>
                      </div>
                    )}
                  </div>

                  {res.status === 'Pending' && (
                    <div className="pt-4 flex flex-col min-[400px]:flex-row gap-3">
                      <button
                        type="button"
                        onClick={() => updateStatus(res, 'Confirmed')}
                        disabled={busyId === res._id}
                        aria-busy={busyId === res._id || undefined}
                        aria-label={`Confirm reservation for ${guestName(res)}`}
                        className="dx-btn-primary flex-1"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                        {busyId === res._id ? 'Working…' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStatus(res, 'Cancelled')}
                        disabled={busyId === res._id}
                        aria-label={`Cancel reservation for ${guestName(res)}`}
                        className="dx-btn-danger flex-1"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
};

export default ReservationManagement;
