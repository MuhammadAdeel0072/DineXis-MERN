import { useState, useEffect, useCallback } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageTitle from '../components/PageTitle';
import { Chips, LoadError, Notice, Pairs, Rows } from '../components/ui';
import Dialog from '../components/Dialog';
import BookingForm from '../components/BookingForm';
import ReasonForm from '../components/ReasonForm';
import { useAuth } from '../hooks/useAuth';
import { useNewest } from '../hooks/useNewest';

const STATUS = {
  Pending: ['Waiting', 'dx-badge-warning'], Confirmed: ['Confirmed', 'dx-badge-success'], Seated: ['Guests are here', 'dx-badge-gold'],
  Completed: ['Finished', 'dx-badge-info'], 'No-show': ['Did not come', 'dx-badge-error'], Cancelled: ['Cancelled', 'dx-badge-error'],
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
  const [keep, setKeep] = useState(0); // minutes a booking keeps its table
  const [open, setOpen] = useState(null); // 'book' or { cancel | table | history: reservation }
  const { can } = useAuth();
  const owner = can('owner');

  const newest = useNewest();
  const fetchReservations = useCallback(async () => {
    const isNewest = newest();
    setLoadError('');
    try {
      const { data } = await api.get('/reservations', { params: { archived: archived || undefined, from: day || undefined, to: day || undefined, status: status || undefined, search: search.trim() || undefined } });
      if (isNewest()) setReservations(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch reservations', error);
      if (isNewest()) setLoadError('Reservations could not be loaded. Check your connection and try again.');
    } finally {
      if (isNewest()) setLoading(false);
    }
  }, [archived, day, status, search, newest]);

  useEffect(() => {
    const first = setTimeout(fetchReservations, search ? 250 : 0);
    socket.on('reservationUpdated', fetchReservations);
    return () => { clearTimeout(first); socket.off('reservationUpdated', fetchReservations); };
  }, [fetchReservations, search]);
  useEffect(() => {
    api.get('/tables').then((res) => setTables(res.data.tables.filter((t) => t.inUse))).catch(() => {});
    api.get('/settings').then((res) => { setToday(res.data.businessDate); setKeep(res.data.reservationMinutes); }).catch(() => {});
  }, []);

  const guestName = (res) =>
    res.guestName || [res.user?.firstName, res.user?.lastName].filter(Boolean).join(' ') || 'Guest';

  const act = async (id, work, message) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await work();
      setOpen((now) => (now === open ? null : now)); // not a window opened while this was being saved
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

  const guests = reservations.filter((r) => !['Cancelled', 'No-show'].includes(r.status)).reduce((sum, r) => sum + (r.numberOfGuests || 0), 0);
  const waiting = reservations.filter((r) => r.status === 'Pending').length;
  const tomorrow = today && new Date(new Date(`${today}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
  const editable = (res) => !archived && ['Pending', 'Confirmed'].includes(res.status);
  const money = (res) => `Rs. ${(res.advanceAmount || 0).toLocaleString()}`;
  const there = (res) => res.paymentMethod === 'At restaurant'; // no account to send it to
  const dateOf = (res) => (res.reservationDate ? new Date(res.reservationDate).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }) : 'No date');

  /** The one next step of a booking; the rest is under More. */
  const nextStep = (res) => {
    if (archived) return null;
    if (res.status === 'Pending') return <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Confirmed')} aria-label={`Confirm reservation for ${guestName(res)}`} className="dx-btn-primary dx-small">Confirm</button>;
    if (res.status === 'Confirmed') return <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Seated')} className="dx-btn-ghost dx-small">Guests are here</button>;
    if (res.status === 'Seated') return <button type="button" disabled={busyId === res._id} onClick={() => updateStatus(res, 'Completed')} className="dx-btn-ghost dx-small">Finish</button>;
    return null;
  };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Reservations" actions={!archived && <><button type="button" onClick={() => setOpen('book')} disabled={!today} className="dx-btn-primary"><Plus className="w-5 h-5" aria-hidden="true" />Book a table</button>{owner && <button type="button" onClick={archivePast} disabled={archiving || loading} aria-busy={archiving || undefined} className="dx-btn-ghost">{archiving ? 'Archiving…' : 'Archive past reservations'}</button>}</>}>
        {archived ? 'Past reservations, kept for your records. They cannot be changed.' : loading ? 'Table bookings' : `${reservations.length} ${reservations.length === 1 ? 'booking' : 'bookings'}, ${guests} guests${waiting ? `, ${waiting} waiting for a decision` : ''}`}
      </PageTitle>
      <div className="flex flex-wrap items-center gap-3">
        {owner && <Chips label="Which reservations to show" options={[[false, 'Current'], [true, 'Archive']]} value={archived} onChange={showList} />}
        <Chips label="Quick days" options={[['', 'All days'], ...(today ? [[today, 'Today'], [tomorrow, 'Tomorrow']] : [])]} value={day} onChange={setDay} />
        <input type="date" aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)} className="dx-input !w-auto !min-h-11 !py-1.5 !rounded-full" />
        <input type="search" aria-label="Find a guest" placeholder="Name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="dx-input !min-h-11 !py-1.5 !rounded-full sm:!w-56" />
      </div>
      <Chips label="Status" options={[['', 'Every status'], ...Object.entries(STATUS).map(([id, [label]]) => [id, label])]} value={status} onChange={setStatus} />

      {loadError && <LoadError message={loadError} onRetry={() => { setLoading(true); fetchReservations(); }} />}
      {loading ? <div role="status" aria-label="Loading reservations" className="dx-skeleton h-64"><span className="sr-only">Loading reservations…</span></div> : !loadError && (
        <Rows fit="l" label="Reservations" cols="84px minmax(0,1.3fr) 52px 90px 140px 124px 204px" head={['Time', 'Guest', 'Guests>', 'Table', 'Advance', 'Status', '']}
          empty={<><strong className="block text-ink">{day || status || search ? 'No reservations match' : archived ? 'The archive is empty' : 'No reservations yet'}</strong>{archived ? 'Reservations you archive are kept here.' : 'When customers book a table, it appears here for you to confirm.'}</>}
          items={reservations.map((res) => {
            const [label, look] = STATUS[res.status] || [res.status, ''];
            return {
              key: res._id,
              cells: [
                <><strong>{res.reservationTime || 'No time'}</strong><span className="block text-sm text-soft">{dateOf(res)}</span></>,
                <><h2 className="font-semibold">{guestName(res)}</h2>{res.phone && <span className="block text-sm text-soft whitespace-nowrap">{res.phone}</span>}</>,
                res.numberOfGuests, res.tableNumber ? `Table ${res.tableNumber}` : <span key="t" className="text-soft">Not chosen</span>,
                res.advanceAmount > 0 ? <span className={`dx-badge ${res.paymentStatus === 'Paid' ? 'dx-badge-success' : 'dx-badge-warning'}`}>{money(res)} {res.paymentStatus === 'Paid' ? 'paid' : there(res) ? 'at restaurant' : 'pending'}</span> : <span className="dx-badge">No advance</span>,
                <span key="s" className={`dx-badge ${look}`}>{label}</span>,
                <>{nextStep(res)}<button type="button" onClick={() => setOpen({ more: res })} aria-label={`More about ${guestName(res)}`} className="dx-btn-ghost dx-small">More</button></>,
              ],
            };
          })} />
      )}
      {!archived && keep && <Notice title={`A booking keeps its table for ${keep} minutes`} action={can('settings.manage') && <Link to="/settings" className="dx-btn-ghost dx-small">Settings</Link>}>You can change this in Settings.</Notice>}
      {open?.more && (
        <Dialog title={guestName(open.more)} onClose={() => setOpen(null)}>
          <div className="space-y-5">
            <Pairs rows={[
              ['When', `${dateOf(open.more)}, ${open.more.reservationTime || 'no time'}`], ['Guests', open.more.numberOfGuests],
              open.more.phone && ['Phone', <a key="p" href={`tel:${open.more.phone}`} className="dx-link">{open.more.phone}</a>], open.more.user?.email && ['Email', <a key="e" href={`mailto:${open.more.user.email}`} className="dx-link">{open.more.user.email}</a>],
              open.more.advanceAmount > 0 && ['Advance', `${money(open.more)}, ${open.more.paymentStatus === 'Paid' ? 'paid' : there(open.more) ? 'to be paid at the restaurant' : 'not received'}${open.more.paymentReference ? ` (${open.more.paymentReference})` : ''}`],
              open.more.specialRequests && ['Request', open.more.specialRequests], open.more.cancelReason && ['Cancelled because', open.more.cancelReason],
              ['Booked', new Date(open.more.createdAt).toLocaleString()], open.more.archivedAt && ['Archived', new Date(open.more.archivedAt).toLocaleString()],
            ]} />
            <div className="grid gap-2.5">
              {editable(open.more) && open.more.advanceAmount > 0 && open.more.paymentStatus !== 'Paid' && <button type="button" disabled={busyId === open.more._id} onClick={() => window.confirm(there(open.more) ? `Did you receive ${money(open.more)} from the guest?` : `Did ${money(open.more)} arrive in your account?`) && act(open.more._id, () => api.put(`/reservations/${open.more._id}/status`, { paymentStatus: 'Paid' }), 'Advance recorded')} className="dx-btn-ghost">Advance received</button>}
              {editable(open.more) && tables.length > 0 && <button type="button" onClick={() => setOpen({ table: open.more })} className="dx-btn-ghost">{open.more.tableNumber ? 'Change table' : 'Choose table'}</button>}
              {!archived && open.more.status === 'Confirmed' && !open.more.startsAt && <button type="button" disabled={busyId === open.more._id} onClick={() => updateStatus(open.more, 'Completed')} className="dx-btn-ghost">Finish</button>}
              {!archived && open.more.status === 'Confirmed' && open.more.startsAt && new Date(open.more.startsAt) <= new Date() && <button type="button" disabled={busyId === open.more._id} onClick={() => updateStatus(open.more, 'No-show')} className="dx-btn-ghost">Did not come</button>}
              {open.more.history?.length > 0 && <button type="button" onClick={() => setOpen({ history: open.more })} className="dx-btn-ghost">History</button>}
              {editable(open.more) && <button type="button" onClick={() => setOpen({ cancel: open.more })} aria-label={`Cancel reservation for ${guestName(open.more)}`} className="dx-btn-danger">Cancel reservation</button>}
            </div>
          </div>
        </Dialog>
      )}
      {open === 'book' && <Dialog wide title="Book a table" onClose={() => setOpen(null)}><BookingForm today={today} tables={tables} busy={Boolean(busyId)} onSave={(body) => act('new', () => api.post('/reservations/desk', body), `Booked for ${body.guestName}`)} /></Dialog>}
      {open?.cancel && (
        <Dialog title="Cancel this reservation?" onClose={() => setOpen(null)}>
          <ReasonForm action="Cancel the reservation" busy={Boolean(busyId)} onSubmit={({ reason }) => updateStatus(open.cancel, 'Cancelled', reason)}>
            <p className="text-sm text-soft">{guestName(open.cancel)} will no longer have a table.{open.cancel.paymentStatus === 'Paid' ? ` The advance of Rs. ${open.cancel.advanceAmount.toLocaleString()} was paid. DineXis does not give it back for you.` : ''}</p>
          </ReasonForm>
        </Dialog>
      )}
      {open?.table && (
        <Dialog title={`Table for ${guestName(open.table)}`} onClose={() => setOpen(null)}>
          <div className="grid grid-cols-2 gap-3">
            {tables.map((t) => <button key={t._id} type="button" disabled={Boolean(busyId) || t._id === open.table.table} onClick={() => act(open.table._id, () => api.put(`/reservations/${open.table._id}/table`, { tableId: t._id }), `Table ${t.number} is booked for ${guestName(open.table)}`)} className="dx-btn-ghost justify-between">{t.number}<span className="text-soft">{t.seats} seats</span></button>)}
          </div>
        </Dialog>
      )}
      {open?.history && (
        <Dialog title={`History of ${guestName(open.history)}`} onClose={() => setOpen(null)}>
          <ol className="space-y-3 text-sm">
            {open.history.history.map((step, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4"><span className="text-ink">{step.status}{step.byName && <span className="text-soft"> by {step.byName}</span>}{step.note && <span className="text-soft">: {step.note}</span>}</span><time className="text-soft">{new Date(step.at).toLocaleString()}</time></li>)}
          </ol>
        </Dialog>
      )}
    </div>
  );
};

export default ReservationManagement;
