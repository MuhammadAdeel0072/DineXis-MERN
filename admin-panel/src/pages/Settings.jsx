import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { errorText } from '../utils/orderText';
import TaxTable from '../components/TaxTable';

const FIELDS = [
  { key: 'deliveryFee', label: 'Delivery fee (Rs)', hint: 'Added to every delivery order, until you add zones under Delivery Areas. Each zone has its own fee.' },
  { key: 'freeDeliveryAbove', label: 'Free delivery above (Rs)', hint: 'Delivery is free when the food costs more than this. 0 means never free. Zones have their own limit.' },
  { key: 'businessDayStartHour', label: 'Business day starts at hour (0 to 12)', hint: 'Sales between midnight and this hour count for the day before in reports.' },
  { key: 'reservationMinutes', label: 'A booking keeps its table for (minutes)', hint: 'Nobody else can book the table in this time.', min: 15 },
  { key: 'reservationAdvance', label: 'Advance for an online booking (Rs)', hint: 'Asked for when guests book in the app. 0 means no advance.' },
];
const WHOLE = ['businessDayStartHour', 'reservationMinutes'];
const RECEIPT = [
  { key: 'businessName', label: 'Restaurant name', max: 80 },
  { key: 'businessAddress', label: 'Address', max: 200 },
  { key: 'businessPhone', label: 'Phone', max: 40 },
  { key: 'taxName', label: 'Name of the tax on the bill', max: 40 },
  { key: 'taxNumber', label: 'Tax registration number', max: 40 },
  { key: 'receiptNote', label: 'Last line of the receipt', max: 200 },
];

const Settings = () => {
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState([]);

  const load = async () => {
    try {
      const [settings, open] = await Promise.all([api.get('/settings'), api.get('/settings/unconfirmed')]);
      setForm(settings.data);
      setUnconfirmed(open.data.unconfirmed);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Settings could not be loaded.'));
    }
  };
  useEffect(() => { load(); }, []);

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const body = Object.fromEntries([...FIELDS, ...RECEIPT, { key: 'pickupEnabled' }].map(({ key }) => [key, form[key]]));
      setForm((await api.put('/settings', body)).data);
      setUnconfirmed(unconfirmed.filter((key) => !(key in body))); // the tax is saved on its own
      setError('');
      toast.success('Settings saved');
    } catch (err) {
      setError(errorText(err, 'Settings could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Business <span className="text-gold">Settings</span></h1>
        <p className="text-muted mt-2 text-sm">These apply to new orders. Orders already placed keep their prices.</p>
      </header>
      {error && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1">{error}</p>
          {!form && <button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button>}
        </div>
      )}
      {!form ? (!error && <div role="status" className="dx-skeleton h-64"><span className="sr-only">Loading settings…</span></div>) : (
        <>
        {unconfirmed.length > 0 && (
          <p role="status" className="px-5 py-4 rounded-2xl border border-gold/30 bg-gold/10 text-sm text-soft-white">
            <strong>Please check these figures before you open.</strong> Those marked “not decided yet” are placeholders, not advice. Saving confirms all of them, except the tax, which you enter below.
          </p>
        )}
        <form onSubmit={save} className="glass rounded-3xl border border-white/5 p-5 sm:p-8 space-y-6">
          {FIELDS.map(({ key, label, hint, min = 0 }) => (
            <div key={key}>
              <label htmlFor={key} className="dx-label">{label}{unconfirmed.includes(key) && <span className="text-gold normal-case tracking-normal"> (not decided yet)</span>}</label>
              <input id={key} type="number" min={min} step={WHOLE.includes(key) ? 1 : 'any'} required aria-describedby={`${key}-hint`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" />
              <p id={`${key}-hint`} className="text-xs text-muted mt-1">{hint}</p>
            </div>
          ))}
          <label className="flex items-center gap-3 min-h-[44px] text-soft-white">
            <input type="checkbox" checked={form.pickupEnabled} onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })} className="w-5 h-5 accent-[#d4af37]" />
            Customers can choose pickup
          </label>
          <fieldset className="space-y-4 border-t border-white/10 pt-6">
            <legend className="sr-only">Receipt</legend>
            <h2 className="text-xl font-bold text-soft-white">On the receipt</h2>
            <p className="text-sm text-muted">Anything you leave empty is not printed.</p>
            {RECEIPT.map(({ key, label, max }) => (
              <div key={key}><label htmlFor={key} className="dx-label">{label}</label>
                <input id={key} maxLength={max} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" /></div>
            ))}
          </fieldset>
          <button type="submit" disabled={saving} className="dx-btn-primary w-full sm:w-auto">{saving ? 'Saving…' : 'Save settings'}</button>
        </form>
        <TaxTable undecided={unconfirmed.includes('taxRatePercent')} onSaved={load} />
        </>
      )}
    </div>
  );
};

export default Settings;
