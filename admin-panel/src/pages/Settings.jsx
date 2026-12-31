import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { errorText } from '../utils/orderText';
import PageTitle from '../components/PageTitle';
import TaxTable from '../components/TaxTable';
import { Card, Field, LoadError, Notice, Toggle } from '../components/ui';

const FIELDS = [
  { key: 'deliveryFee', label: 'Delivery fee (Rs)', hint: 'Added to every delivery order, until you add zones under Delivery areas. Each zone has its own fee.' },
  { key: 'freeDeliveryAbove', label: 'Free delivery above (Rs)', hint: 'Delivery is free when the food costs more than this. 0 means never free. Zones have their own limit.' },
  { key: 'businessDayStartHour', label: 'Business day starts at hour (0 to 12)', hint: 'Sales between midnight and this hour count for the day before in reports.' },
  { key: 'reservationMinutes', label: 'A booking keeps its table for (minutes)', hint: 'Nobody else can book the table in this time.', min: 15 },
  { key: 'reservationAdvance', label: 'Advance for an online booking (Rs)', hint: 'Asked for when guests book in the app. 0 means no advance. Without a payment account, they pay it at the restaurant.' },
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

  const figure = ({ key, label, hint, min = 0 }) => (
    <div key={key}>
      <label htmlFor={key} className="dx-label">{label}{unconfirmed.includes(key) && <span className="text-rust"> (not decided yet)</span>}</label>
      <input id={key} form="settings" type="number" min={min} step={WHOLE.includes(key) ? 1 : 'any'} required aria-describedby={`${key}-hint`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="dx-input" />
      <p id={`${key}-hint`} className="dx-hint">{hint}</p>
    </div>
  );
  const count = unconfirmed.length;
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Settings" actions={form && <button type="submit" form="settings" disabled={saving} className="dx-btn-primary">{saving ? 'Saving…' : 'Save settings'}</button>}>These apply to new orders. Orders already placed keep their prices.</PageTitle>
      {error && (form ? <Notice kind="error">{error}</Notice> : <LoadError message={error} onRetry={load} />)}
      {!form ? (!error && <div role="status" className="dx-skeleton h-64"><span className="sr-only">Loading settings…</span></div>) : (
        <>
          {count > 0 && <Notice kind="warning" title={`${count} ${count === 1 ? 'figure is' : 'figures are'} not decided yet`}>They are placeholders, not advice. Check them before you open. Saving confirms all of them, except the tax, which you enter on its own.</Notice>}
          <form id="settings" onSubmit={save} />
          {/* The tax is a form of its own, so the fields name the form they belong to. */}
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
            <Card title="Delivery and bookings" className="space-y-4">
              {FIELDS.filter((f) => f.key !== 'businessDayStartHour').map(figure)}
              <Toggle label="Customers can choose pickup" checked={Boolean(form.pickupEnabled)} onChange={(pickupEnabled) => setForm({ ...form, pickupEnabled })} />
            </Card>
            <div className="space-y-5 min-w-0">
              <TaxTable undecided={unconfirmed.includes('taxRatePercent')} onSaved={load} />
              <Card title="Business day">{figure(FIELDS.find((f) => f.key === 'businessDayStartHour'))}</Card>
            </div>
            <Card title="On the receipt" className="space-y-4">
              {RECEIPT.map(({ key, label, max }) => <Field key={key} form="settings" label={label} maxLength={max} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />)}
              <p className="dx-hint">Anything you leave empty is not printed.</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default Settings;
