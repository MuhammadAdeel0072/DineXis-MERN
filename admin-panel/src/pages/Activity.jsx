import { useState, useEffect } from 'react';
import api from '../services/api';
import Pager from '../components/Pager';
import { errorText } from '../utils/orderText';

const AREAS = [['', 'Everything'], ['payment', 'Payments'], ['shift', 'Cash shifts'], ['rider', 'Riders'], ['expense', 'Expenses'], ['account', 'Wallets and bank'], ['day', 'Closed days'], ['table', 'Tables'], ['stock', 'Stock'], ['purchase', 'Buying'], ['order', 'Orders'], ['zone', 'Delivery areas'], ['feedback', 'Feedback'], ['branch', 'Branches'], ['roster', 'Roster'], ['attendance', 'Hours'], ['leave', 'Leave'], ['checklist', 'Checklists'], ['reservation', 'Reservations'], ['staff', 'Staff'], ['access', 'Access'], ['menu', 'Prices'], ['settings', 'Settings']];

/** What staff did to money, access and settings. Nobody can edit it. */
const Activity = () => {
  const [area, setArea] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api.get('/audit', { params: { page, limit: 30, ...(area && { area }) } })
      .then((res) => { if (current) { setData(res.data); setError(''); } })
      .catch((err) => { if (current) setError(errorText(err, 'The activity log could not be loaded.')); });
    return () => { current = false; };
  }, [area, page, attempt]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Activity <span className="text-gold">Log</span></h1>
        <p className="text-muted mt-2 text-sm">Who changed payments, cash, access, prices and settings. Entries cannot be edited or removed.</p>
      </header>
      <select aria-label="Show" value={area} onChange={(e) => { setArea(e.target.value); setPage(1); }} className="dx-input !w-auto">
        {AREAS.map(([id, label]) => <option key={label} value={id}>{label}</option>)}
      </select>
      {error && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1">{error}</p>
          <button type="button" onClick={() => setAttempt(attempt + 1)} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}
      {!data ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <div className="glass rounded-3xl border border-white/5 overflow-hidden">
          {data.entries.length === 0 && <p className="dx-empty">Nothing recorded yet.</p>}
          <ul className="divide-y divide-white/5">
            {data.entries.map((entry) => (
              <li key={entry._id} className="px-4 sm:px-6 py-4">
                <p className="text-soft-white font-semibold break-words">{entry.summary}</p>
                <p className="text-xs text-muted mt-1">{entry.actorName} ({entry.actorRole}) · {new Date(entry.createdAt).toLocaleString()}</p>
              </li>
            ))}
          </ul>
          <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
};

export default Activity;
