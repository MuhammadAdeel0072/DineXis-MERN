import { useState, useEffect, useCallback } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { Calendar, Users, Phone, Check, X, Clock, Mail, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Dialog from '../components/Dialog';
import BookingForm from '../components/BookingForm';
import ReasonForm from '../components/ReasonForm';
import { useAuth } from '../hooks/useAuth';

const STATUS_BADGES = {
  Pending: 'dx-badge dx-badge-warning',
  Confirmed: 'dx-badge dx-badge-success',
  Cancelled: 'dx-badge dx-badge-error',
  Seated: 'dx-badge dx-badge-gold',
  'No-show': 'dx-badge dx-badge-error',
  Completed: 'dx-badge dx-badge-info'
};
const DONE = { Confirmed: 'Confirmed', Seated: 'Seated', 'No-show': 'Marked as no-show', Completed: 'Finished', Cancelled: 'Cancelled' };

const ReservationManagement = () => {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState(false); // which list is shown
  const [day, setDay] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [tables, setTables] = useState([]);
  const [today, setToday] = useState('');
  const [open, setOpen] = useState(null); // 'book' or { cancel | table | history: reservation }
  const { can } = useAuth();
  const owner = can('owner');

  const fetchReservations = useCallback(async () => {
    setLoadError('');
    try {
      const { data } = await api.get('/reservations', { params: { archived: archived || undefined, from: day || undefined, to: day || undefined, status: status || undefined, search: search.trim() || undefined } });
      setReservations(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch reservations', error);
      setLoadError('Reservations could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [archived, day, status, search]);

  useEffect(() => {
    const first = setTimeout(fetchReservations, search ? 250 : 0);
    socket.on('reservationUpdated', fetchReservations);
    return () => { clearTimeout(first); socket.off('reservationUpdated', fetchReservations); };
  }, [fetchReservations, search]);
  useEffect(() => {
    api.get('/tables').then((res) => setTables(res.data.tables.filter((t) => t.inUse))).catch(() => {});
    api.get('/settings').then((res) => setToday(res.data.businessDate)).catch(() => {});
  }, []);

  const guestName = (res) =>
    res.guestName || [res.user?.firstName, res.user?.lastName].filter(Boolean).join(' ') || 'Guest';

  const act = async (id, work, message) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await work();
      setOpen(null);
      toast.success(message);
      fetchReservations();
    } catch (error) {
      toast.error(error.response?.data?.message || 'The reservation could not be updated. Try again.');
    } finally {
      setBusyId(null);
    }
  };
  const updateStatus = (res, next, reason) => act(res._id, () => api.put(`/reservations/${res._id}/status`, { status: next, reason }), `${DONE[next]}: ${guestName(res)}`);

  const archivePast = async () => {
    if (archiving) return;
    if (!window.confirm('Move reservations from before today to the archive? They leave this list but are kept, and you can read them under Archive.')) return;
    setArchiving(true);
    try {
      const { data } = await api.post('/reservations/archive-past');
      toast.success(data.message);
      fetchReservations();
    } catch (error) {
      console.error('Failed to archive past reservations', error);
      toast.error(error.response?.data?.message || 'Past reservations could not be archived. Try again.');
    } finally {
      setArchiving(false);
    }
  };

  const showList = (next) => {
    if (next === archived) return;
    setLoading(true);
    setReservations([]);
    setArchived(next);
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
            {archived ? 'Past reservations, kept for your records. They cannot be changed.' : 'Review table bookings and confirm or cancel them.'}
            {!archived && !loading && !loadError && ` ${pendingCount} waiting for a decision.`}
          </p>
        </div>
        {!archived && <button type="button" onClick={() => setOpen('book')} disabled={!today} className="dx-btn-primary shrink-0 w-full md:w-auto md:ml-auto">Book a table</button>}
        {!archived && owner && (
          <button
            type="button"
            onClick={archivePast}
            disabled={archiving || loading}
            aria-busy={archiving || undefined}
            className="dx-btn-ghost shrink-0 w-full md:w-auto"
          >
            {archiving ? 'Archiving…' : 'Archive past reservations'}
          </button>
        )}
      </header>

      <div className="flex flex-wrap gap-3">
        {owner && (
          <div role="group" aria-label="Which reservations to show" className="flex gap-2">
            {[[false, 'Current'], [true, 'Archive']].map(([value, label]) => (
              <button key={label} type="button" aria-pressed={archived === value} onClick={() => showList(value)}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition-all ${archived === value ? 'bg-gold text-charcoal' : 'text-muted hover:text-soft-white bg-white/5'}`}>{label}</button>
            ))}
          </div>
        )}
        <input type="date" aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)} className="dx-input !w-auto" />
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="dx-input !w-auto">
          <option value="">Every status</option>
          {Object.keys(STATUS_BADGES).map((name) => <option key={name}>{name}</option>)}
        </select>
        <input type="search" aria-label="Find a guest" placeholder="Name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !w-auto" />
      </div>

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
          <p className="font-bold text-soft-white">{day || status || search ? 'No reservations match' : archived ? 'The archive is empty' : 'No reservations yet'}</p>
          <p className="text-sm mt-2">{archived ? 'Reservations you archive are kept here.' : 'When customers book a table, their reservation will appear here for you to confirm.'}</p>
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
                        <p className="text-muted text-xs font-bold uppercase tracking-widest">{res.numberOfGuests} guests{res.tableNumber ? `, table ${res.tableNumber}` : ''}</p>
                      </div>
                    </div>
                    <span className={`${STATUS_BADGES[res.status] || 'dx-badge'} shrink-0`}>{res.status}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <div className="flex items-center gap-2 sm:gap-3 text-muted min-w-0">
                      <Calendar className="w-4 h-4 text-gold shrink-0" aria-hidden="true" />
                      <span className="text-sm">
                        <span className="sr-only">Date: </span>
                        {res.reservationDate ? new Date(res.reservationDate).toLocaleDateString(undefined, { timeZone: 'UTC' }) : 'Date not set'}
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

                    <dl className="text-sm text-muted space-y-1 break-words">
                      <div>Advance: Rs. {(res.advanceAmount || 0).toLocaleString()}, {res.paymentStatus === 'Paid' ? 'paid' : 'not received'}{res.paymentReference ? ` (${res.paymentReference})` : ''}</div>
                      {res.specialRequests && <div>Request: {res.specialRequests}</div>}
                      {res.cancelReason && <div>Cancelled because: {res.cancelReason}</div>}
                      <div>Booked {new Date(res.createdAt).toLocaleString()}{res.archivedAt ? `, archived ${new Date(res.archivedAt).toLocaleString()}` : ''}</div>
                    </dl>

                  <div className="flex flex-wrap gap-2">
                    {!archived && res.status === 'Pending' && <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Confirmed')} aria-label={`Confirm reservation for ${guestName(res)}`} className="dx-btn-primary text-xs"><Check className="w-4 h-4" aria-hidden="true" /> Confirm</button>}
                    {!archived && res.status === 'Confirmed' && <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Seated')} className="dx-btn-primary text-xs">Guests are here</button>}
                    {!archived && res.status === 'Confirmed' && res.startsAt && new Date(res.startsAt) <= new Date() && <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'No-show')} className="dx-btn-ghost text-xs">Did not come</button>}
                    {!archived && (res.status === 'Seated' || (res.status === 'Confirmed' && !res.startsAt)) && <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Completed')} className="dx-btn-ghost text-xs">Finish</button>}
                    {!archived && ['Pending', 'Confirmed'].includes(res.status) && tables.length > 0 && <button type="button" onClick={() => setOpen({ table: res })} className="dx-btn-ghost text-xs">{res.tableNumber ? 'Change table' : 'Choose table'}</button>}
                    {!archived && res.advanceAmount > 0 && res.paymentStatus !== 'Paid' && ['Pending', 'Confirmed'].includes(res.status) && <button type="button" disabled={busyId === res._id} onClick={() => window.confirm(`Did Rs. ${res.advanceAmount.toLocaleString()} arrive in your account?`) && act(res._id, () => api.put(`/reservations/${res._id}/status`, { paymentStatus: 'Paid' }), 'Advance recorded')} className="dx-btn-ghost text-xs">Advance received</button>}
                    {!archived && ['Pending', 'Confirmed'].includes(res.status) && <button type="button" onClick={() => setOpen({ cancel: res })} aria-label={`Cancel reservation for ${guestName(res)}`} className="dx-btn-ghost text-xs"><X className="w-4 h-4" aria-hidden="true" /> Cancel</button>}
                    {res.history?.length > 0 && <button type="button" onClick={() => setOpen({ history: res })} className="dx-btn-ghost text-xs">History</button>}
                  </div>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}
      {open === 'book' && <Dialog wide title="Book a table" onClose={() => setOpen(null)}><BookingForm today={today} tables={tables} busy={Boolean(busyId)} onSave={(body) => act('new', () => api.post('/reservations/desk', body), `Booked for ${body.guestName}`)} /></Dialog>}
      {open?.cancel && (
        <Dialog title="Cancel this reservation?" onClose={() => setOpen(null)}>
          <ReasonForm action="Cancel the reservation" busy={Boolean(busyId)} onSubmit={({ reason }) => updateStatus(open.cancel, 'Cancelled', reason)}>
            <p className="text-sm text-muted">{guestName(open.cancel)} will no longer have a table.{open.cancel.paymentStatus === 'Paid' ? ` The advance of Rs. ${open.cancel.advanceAmount.toLocaleString()} was paid. DineXis does not give it back for you.` : ''}</p>
          </ReasonForm>
        </Dialog>
      )}
      {open?.table && (
        <Dialog title={`Table for ${guestName(open.table)}`} onClose={() => setOpen(null)}>
          <div className="grid grid-cols-2 gap-3">
            {tables.map((t) => <button key={t._id} type="button" disabled={Boolean(busyId) || t._id === open.table.table} onClick={() => act(open.table._id, () => api.put(`/reservations/${open.table._id}/table`, { tableId: t._id }), `Table ${t.number} is booked for ${guestName(open.table)}`)} className="dx-btn-ghost justify-between">{t.number}<span className="text-muted">{t.seats} seats</span></button>)}
          </div>
        </Dialog>
      )}
      {open?.history && (
        <Dialog title={`History of ${guestName(open.history)}`} onClose={() => setOpen(null)}>
          <ol className="space-y-3 text-sm">
            {open.history.history.map((step, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4"><span className="text-soft-white">{step.status}{step.byName && <span className="text-muted"> by {step.byName}</span>}{step.note && <span className="text-muted">: {step.note}</span>}</span><time className="text-muted">{new Date(step.at).toLocaleString()}</time></li>)}
          </ol>
        </Dialog>
      )}
    </motion.div>
  );
};

export default ReservationManagement;
