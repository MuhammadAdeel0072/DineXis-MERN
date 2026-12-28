import { useState } from 'react';
import api from '../services/api';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import Dialog from './Dialog';

/** One customer's points: every line of the history, and a correction with a reason. */
const PointsDialog = ({ user, onClose, onChanged }) => {
  const { data, error, load } = useLoad(`/loyalty/customers/${user._id}`, 'The points could not be loaded.');
  const { busy, save } = useSave();
  const [form, setForm] = useState({ points: '', reason: '' });
  const [requestId, setRequestId] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const submit = (event) => {
    event.preventDefault();
    save(() => api.post(`/loyalty/customers/${user._id}/adjust`, { points: Number(form.points), reason: form.reason, requestId }), 'Points changed', () => {
      setForm({ points: '', reason: '' }); setRequestId(`${Date.now()}-${Math.random().toString(36).slice(2)}`); load(); onChanged();
    });
  };
  return (
    <Dialog title={`Points of ${[user.firstName, user.lastName].filter(Boolean).join(' ')}`} onClose={onClose}>
      {error ? <p role="alert" className="dx-alert-error">{error}</p> : !data ? <div role="status" className="dx-skeleton h-48"><span className="sr-only">Loading…</span></div> : (
        <div className="space-y-5">
          <p className="text-soft-white"><strong className="text-2xl text-gold tabular-nums">{data.loyaltyPoints || 0}</strong> points, {data.loyaltyTier} tier</p>
          <form onSubmit={submit} className="space-y-3">
            <div><label htmlFor="points-change" className="dx-label">Add or take points</label><input id="points-change" type="number" step="1" required placeholder="50 or -50" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value })} className="dx-input" /></div>
            <div><label htmlFor="points-reason" className="dx-label">Reason, which the customer sees</label><input id="points-reason" required minLength={3} maxLength={200} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
            <button type="submit" disabled={busy || !Number(form.points)} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Change points'}</button>
          </form>
          <section aria-label="History"><h3 className="ins-h2 mb-2">History</h3>
            {data.transactions.length === 0 ? <p className="text-sm text-muted">No points yet.</p> : (
              <ul className="divide-y divide-white/10">{data.transactions.map((t) => (
                <li key={t._id} className="py-2.5 flex justify-between gap-4 text-sm"><div className="min-w-0"><p className="text-soft-white break-words">{t.description}</p><p className="text-muted">{new Date(t.transactionDate).toLocaleDateString()}{t.expiresAt && t.points > 0 ? `, until ${new Date(t.expiresAt).toLocaleDateString()}` : ''}</p></div>
                  <p className={`font-semibold tabular-nums ${t.points < 0 ? 'text-muted' : 'text-success'}`}>{t.points > 0 ? '+' : '−'}{Math.abs(t.points)}</p></li>
              ))}</ul>
            )}</section>
        </div>
      )}
    </Dialog>
  );
};

export default PointsDialog;
