import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { errorText } from '../utils/orderText';
import { accountName, dayName, personName } from '../utils/moneyText';
import { WAYS as AT_COUNTER } from '../utils/billMath';

// Online payment has a rate only where the owner entered one.
const WAYS = [...AT_COUNTER, 'Online'];
const rateText = (rate) => (rate === undefined ? 'Not entered' : `${rate}%`);

const NONE = Object.fromEntries(WAYS.map((way) => [way, '']));

/** The tax the owner entered, by way to pay and first day. */
const TaxTable = ({ undecided, onSaved }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/settings/taxes').then((res) => { setData(res.data); setError(''); }).catch((err) => setError(errorText(err, 'The tax rates could not be loaded.'))), []);
  useEffect(() => { load(); }, [load]);

  const act = async (work, message) => {
    setBusy(true);
    try {
      await work();
      setForm(null);
      toast.success(message);
      await load();
      onSaved();
    } catch (err) {
      toast.error(errorText(err, 'The tax rates could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const save = (event) => {
    event.preventDefault();
    act(() => api.post('/settings/taxes', { from: form.from, note: form.note, rates: Object.fromEntries(WAYS.filter((way) => form[way] !== '').map((way) => [way, Number(form[way])])) }), 'Tax rates saved');
  };

  return (
    <section aria-labelledby="tax-title" className="glass rounded-3xl border border-white/5 p-5 sm:p-8 space-y-5">
      <div>
        <h2 id="tax-title" className="text-xl font-bold text-soft-white">Tax{undecided && <span className="text-gold text-sm font-normal"> (not decided yet)</span>}</h2>
        <p className="text-sm text-muted mt-1">Added to the food price, not to delivery. DineXis does not know which rates apply to you: ask your accountant. Bills keep the rates of the day they were opened.</p>
      </div>
      {error && <p role="alert" className="dx-alert-error">{error}</p>}
      {data && (
        <>
          <dl aria-label="Tax today" className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {WAYS.map((way) => <div key={way} className="rounded-2xl border border-white/10 p-3"><dt className="text-sm text-muted">{accountName(way)}</dt><dd className="text-xl font-bold text-gold">{rateText(data.current[way])}</dd></div>)}
          </dl>
          {data.rates.length > 0 && (
            <ul className="divide-y divide-white/5 text-sm">
              {data.rates.map((entry) => (
                <li key={entry._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0"><p className="text-soft-white font-semibold">From {dayName(entry.from)}</p>
                    <p className="text-muted break-words">{WAYS.filter((way) => entry.rates[way] !== undefined).map((way) => `${accountName(way)} ${entry.rates[way]}%`).join(', ')}</p>
                    <p className="text-muted break-words">{[entry.note, personName(entry.by) && `entered by ${personName(entry.by)}`].filter(Boolean).join(', ')}</p></div>
                  {entry.from > data.today && <button type="button" disabled={busy} onClick={() => act(() => api.delete(`/settings/taxes/${entry._id}`), 'Planned rates removed')} className="dx-btn-ghost text-xs">Remove</button>}
                </li>
              ))}
            </ul>
          )}
          {!form ? <button type="button" onClick={() => setForm({ ...NONE, from: data.today, note: '' })} className="dx-btn-primary">Enter tax rates</button> : (
            <form onSubmit={save} className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {WAYS.map((way) => <div key={way}><label htmlFor={`tax-${way}`} className="dx-label">{accountName(way)} (%{way === 'Online' ? ', if used' : ''})</label><input id={`tax-${way}`} type="number" min="0" max="100" step="any" required={way !== 'Online'} value={form[way]} onChange={(e) => setForm({ ...form, [way]: e.target.value })} className="dx-input" /></div>)}
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label htmlFor="tax-from" className="dx-label">First day</label><input id="tax-from" type="date" min={data.today} required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="dx-input" /></div>
                <div><label htmlFor="tax-note" className="dx-label">Source or note (optional)</label><input id="tax-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="dx-input" /></div>
              </div>
              <div className="flex gap-3"><button type="button" onClick={() => setForm(null)} className="dx-btn-ghost">Back</button><button type="submit" disabled={busy} className="dx-btn-primary">Save tax rates</button></div>
            </form>
          )}
        </>
      )}
    </section>
  );
};

export default TaxTable;
