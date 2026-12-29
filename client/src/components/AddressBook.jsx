import { useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { addAddress, changeAddress, removeAddress } from '../services/userService';
import { useZones, zoneOf } from '../hooks/useZones';
import AreaSelect from './AreaSelect';
import { ActionBar, Empty, Notice, Sheet } from './ui';
import { addressText } from '../utils/addressText';

const EMPTY = { label: '', street: '', area: '', city: '', landmark: '' };
const FIELDS = [
  ['label', 'Name of this address', { maxLength: 40, placeholder: 'e.g. Home' }],
  ['street', 'House and street', { maxLength: 500, required: true, autoComplete: 'street-address' }],
  ['area', 'Area', { maxLength: 100 }],
  ['city', 'City', { maxLength: 100, autoComplete: 'address-level2' }],
  ['landmark', 'Landmark', { maxLength: 200, placeholder: 'e.g. opposite the park' }],
];

const AddressForm = ({ address, zones, busy, onSave, onCancel }) => {
  const [form, setForm] = useState({ ...EMPTY, ...Object.fromEntries(Object.entries(address || {}).filter(([key]) => key in EMPTY)) });
  const set = (key, value) => setForm({ ...form, [key]: value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="dx-rise dx-card p-5 space-y-4">
      <h2 className="dx-h3">{address ? 'Change address' : 'New address'}</h2>
      {FIELDS.map(([key, label, props]) => (
        <div key={key}>
          <label htmlFor={`address-${key}`} className="dx-label">{label}</label>
          {key === 'area' && zones?.length
            ? <AreaSelect id="address-area" zones={zones} value={zoneOf(zones, form.area)?.areas.find((a) => a.toLowerCase() === form.area.toLowerCase()) || ''} onChange={(area) => set('area', area)} />
            : <input id={`address-${key}`} value={form[key]} onChange={(e) => set(key, e.target.value)} className="dx-input" {...props} />}
        </div>
      ))}
      <ActionBar><div className="flex gap-3"><button type="button" disabled={busy} onClick={onCancel} className="dx-btn-ghost">Cancel</button><button type="submit" disabled={busy} className="dx-btn-primary flex-1">{busy ? 'Saving…' : 'Save address'}</button></div></ActionBar>
    </form>
  );
};

/** A customer's delivery addresses. */
const AddressBook = ({ addresses, onChanged }) => {
  const zones = useZones();
  const [editing, setEditing] = useState(null); // an address, or 'new'
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work, done) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      await onChanged();
      setEditing(null);
      setRemoving(null);
      toast.success(done);
    } catch (err) {
      setError(err.response?.data?.message || 'Your addresses could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <Notice kind="error">{error}</Notice>}
      {addresses.length === 0 && !editing && <Empty icon={MapPin} title="No saved addresses">Save one here to check out faster next time.</Empty>}
      <ul className="space-y-4">
        {addresses.map((address) => {
          const name = address.label || address.street;
          return (
            <li key={address._id} aria-label={name} className="dx-card p-5">
              <h2 className="dx-h3 dx-break">{address.label || 'Address'}</h2>
              <p className="dx-help mt-1.5 dx-break">{addressText(address)}</p>
              {address.isDefault && <span className="dx-badge dx-badge-warning mt-2.5">Default</span>}
              {zones?.length > 0 && !zoneOf(zones, address.area) && <p className="text-sm text-warn mt-2">{address.area ? 'We do not deliver to this area at the moment.' : 'Choose an area, so we know the delivery fee.'}</p>}
              <div className="flex flex-wrap gap-2.5 mt-3.5">
                {!address.isDefault && <button type="button" disabled={busy} onClick={() => run(() => changeAddress(address._id, { isDefault: true }), 'Default address changed')} className="dx-btn-ghost dx-small">Use as default</button>}
                <button type="button" onClick={() => setEditing(address)} aria-label={`Change ${name}`} className="dx-btn-ghost dx-small">Change</button>
                <button type="button" onClick={() => setRemoving(address)} aria-label={`Remove ${name}`} className="dx-btn-danger dx-small">Remove</button>
              </div>
            </li>
          );
        })}
      </ul>
      {editing
        ? <AddressForm key={editing._id || 'new'} address={editing === 'new' ? null : editing} zones={zones} busy={busy} onCancel={() => setEditing(null)} onSave={(form) => run(() => (editing === 'new' ? addAddress(form) : changeAddress(editing._id, form)), 'Address saved')} />
        : <button type="button" onClick={() => setEditing('new')} className="dx-btn-primary w-full"><Plus className="w-5 h-5" aria-hidden="true" />Add address</button>}
      <Sheet open={Boolean(removing)} title={`Remove ${removing?.label || 'this address'}?`} onClose={() => setRemoving(null)}>
        <p className="dx-help mb-5 dx-break">{removing && addressText(removing)}</p>
        <div className="space-y-3"><button type="button" disabled={busy} onClick={() => run(() => removeAddress(removing._id), 'Address removed')} className="dx-btn-danger w-full">Yes, remove</button><button type="button" onClick={() => setRemoving(null)} className="dx-btn-ghost w-full">Keep</button></div>
      </Sheet>
    </div>
  );
};

export default AddressBook;
