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
    <section aria-labelledby="tax-title" className="dx-card p-5 md:p-[22px] space-y-5">
      <div>
        <h2 id="tax-title" className="dx-h3">Tax{undecided && <span className="text-rust font-medium"> (not decided yet)</span>}</h2>
        <p className="text-sm text-soft mt-1">Added to the food price, not to delivery. DineXis does not know which rates apply to you: ask your accountant. Bills keep the rates of the day they were opened.</p>
      </div>
      {error && <p role="alert" className="dx-alert-error">{error}</p>}
      {data && (
        <>
          <div className="rounded-2xl border border-line overflow-hidden text-[15px]">
            <p aria-hidden="true" className="flex justify-between px-4 py-2.5 bg-tint text-[13px] font-medium text-soft"><span>Paid by</span><span>Tax today</span></p>
            <dl aria-label="Tax today" className="divide-y divide-line">
              {WAYS.map((way) => <div key={way} className="flex justify-between gap-4 px-4 py-3"><dt className="font-semibold">{accountName(way)}</dt><dd>{rateText(data.current[way])}</dd></div>)}
            </dl>
          </div>
          {data.rates.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {data.rates.map((entry) => (
                <li key={entry._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0"><p className="text-ink font-semibold">From {dayName(entry.from)}</p>
                    <p className="text-soft break-words">{WAYS.filter((way) => entry.rates[way] !== undefined).map((way) => `${accountName(way)} ${entry.rates[way]}%`).join(', ')}</p>
                    <p className="text-soft break-words">{[entry.note, personName(entry.by) && `entered by ${personName(entry.by)}`].filter(Boolean).join(', ')}</p></div>
                  {entry.from > data.today && <button type="button" disabled={busy} onClick={() => act(() => api.delete(`/settings/taxes/${entry._id}`), 'Planned rates removed')} className="dx-btn-ghost dx-small">Remove</button>}
                </li>
              ))}
            </ul>
          )}
          {!form ? <button type="button" onClick={() => setForm({ ...NONE, from: data.today, note: '' })} className="dx-btn-ghost">Enter tax rates</button> : (
            <form onSubmit={save} className="space-y-4">
              <div className="grid grid-cols-2 items-end gap-3">
                {WAYS.map((way) => <div key={way}><label htmlFor={`tax-${way}`} className="dx-label">{accountName(way)} (%{way === 'Online' ? ', if used' : ''})</label><input id={`tax-${way}`} type="number" min="0" max="100" step="any" required={way !== 'Online'} value={form[way]} onChange={(e) => setForm({ ...form, [way]: e.target.value })} className="dx-input" /></div>)}
              </div>
              <div className="grid gap-3">
                <div><label htmlFor="tax-from" className="dx-label">First day</label><input id="tax-from" type="date" min={data.today} required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="dx-input" /></div>
                <div><label htmlFor="tax-note" className="dx-label">Source or note (optional)</label><input id="tax-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="dx-input" /></div>
              </div>
              <div className="flex flex-wrap gap-3"><button type="button" onClick={() => setForm(null)} className="dx-btn-ghost">Back</button><button type="submit" disabled={busy} className="dx-btn-primary">Save tax rates</button></div>
            </form>
          )}
        </>
      )}
    </section>
  );
};

export default TaxTable;
