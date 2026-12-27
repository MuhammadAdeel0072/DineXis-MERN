import { useState, useEffect } from 'react';
import api from '../services/api';
import { errorText } from '../utils/orderText';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';

/** Book for a guest who calls. Shows at once whether the time is free. */
const BookingForm = ({ today, tables, busy, onSave }) => {
  const [form, setForm] = useState({ guestName: '', phone: '', reservationDate: today, reservationTime: '', numberOfGuests: '2', tableId: '', specialRequests: '' });
  const [free, setFree] = useState(null);
  // Staff book for their own branch. An owner who looks at all of them says which.
  const { can } = useAuth();
  const { branches, several, chosen } = useBranches();
  const [picked, setPicked] = useState('main');
  const choose = can('owner') && several && chosen === 'all';
  const branchId = choose ? picked : undefined;
  const [requestId] = useState(() => `${Date.now()}-${Math.random()}`);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const { reservationDate: date, reservationTime: time, numberOfGuests: guests } = form;

  useEffect(() => {
    if (!date || !time || !guests) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      api.get('/reservations/availability', { params: { date, time, guests, branchId } })
        .then((res) => { if (current) setFree(res.data); })
        .catch((err) => { if (current) setFree({ available: false, message: errorText(err, 'Could not check this time.'), times: [] }); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [date, time, guests, branchId]);

  const field = (key, label, props) => <div><label htmlFor={`book-${key}`} className="dx-label">{label}</label><input id={`book-${key}`} value={form[key]} onChange={set(key)} className="dx-input" {...props} /></div>;
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave({ ...form, branchId, requestId, numberOfGuests: Number(guests), tableId: form.tableId || undefined }); }}>
      <div className="grid sm:grid-cols-2 gap-4">
        {field('guestName', 'Guest name', { required: true, maxLength: 100, 'data-autofocus': true })}
        {field('phone', 'Phone', { required: true, type: 'tel', maxLength: 30 })}
        {field('reservationDate', 'Date', { required: true, type: 'date', min: today })}
        {field('reservationTime', 'Time', { required: true, type: 'time' })}
        {field('numberOfGuests', 'Guests', { required: true, type: 'number', min: 1, max: 50, step: 1 })}
        {choose && <div><label htmlFor="book-branch" className="dx-label">Branch</label><select id="book-branch" value={picked} onChange={(e) => setPicked(e.target.value)} className="dx-input">{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select></div>}
        {!choose && tables.length > 0 && (
          <div><label htmlFor="book-table" className="dx-label">Table</label>
            <select id="book-table" value={form.tableId} onChange={set('tableId')} className="dx-input">
              <option value="">The smallest that fits</option>
              {tables.map((t) => <option key={t._id} value={t._id}>{t.number}, {t.seats} seats</option>)}
            </select></div>
        )}
      </div>
      {field('specialRequests', 'Request (optional)', { maxLength: 500 })}
      {free && time && <p role="status" className={free.available ? 'text-success' : 'text-error'}>{free.available ? 'This time is free.' : `${free.message}.${free.times.length ? ` Free: ${free.times.slice(0, 12).join(', ')}` : ''}`}</p>}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Book the table'}</button>
    </form>
  );
};

export default BookingForm;
