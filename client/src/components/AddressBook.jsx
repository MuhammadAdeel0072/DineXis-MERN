import { useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { addAddress, changeAddress, removeAddress } from '../services/userService';
import { useZones, zoneOf } from '../hooks/useZones';
import AreaSelect from './AreaSelect';
import { addressText } from '../utils/addressText';

const EMPTY = { label: '', street: '', area: '', city: '', landmark: '' };
const FIELDS = [
  ['label', 'Name of this address', { maxLength: 40, placeholder: 'e.g. Home' }],
  ['street', 'House and street *', { maxLength: 500, required: true, autoComplete: 'street-address' }],
  ['area', 'Area', { maxLength: 100 }],
  ['city', 'City', { maxLength: 100, autoComplete: 'address-level2' }],
  ['landmark', 'Landmark', { maxLength: 200, placeholder: 'e.g. opposite the park' }],
];

const AddressForm = ({ address, zones, busy, onSave, onCancel }) => {
  const [form, setForm] = useState({ ...EMPTY, ...Object.fromEntries(Object.entries(address || {}).filter(([key]) => key in EMPTY)) });
  const set = (key, value) => setForm({ ...form, [key]: value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="p-4 sm:p-5 bg-white/[0.02] border border-white/10 rounded-3xl space-y-4">
      <h3 className="text-lg font-serif font-bold text-white">{address ? 'Change address' : 'New address'}</h3>
      {FIELDS.map(([key, label, props]) => (
        <div key={key}>
          <label htmlFor={`address-${key}`} className="dx-label">{label}</label>
          {key === 'area' && zones?.length
            ? <AreaSelect id="address-area" zones={zones} value={zoneOf(zones, form.area)?.areas.find((a) => a.toLowerCase() === form.area.toLowerCase()) || ''} onChange={(area) => set('area', area)} />
            : <input id={`address-${key}`} value={form[key]} onChange={(e) => set(key, e.target.value)} className="dx-input" {...props} />}
        </div>
      ))}
      <div className="flex flex-col sm:flex-row gap-3">
        <button type="submit" disabled={busy} className="dx-btn-primary flex-1">{busy ? 'Saving…' : 'Save address'}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="dx-btn-ghost flex-1">Cancel</button>
      </div>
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
    <div className="space-y-5">
      {error && <div role="alert" className="dx-alert-error"><p>{error}</p></div>}
      {editing
        ? <AddressForm key={editing._id || 'new'} address={editing === 'new' ? null : editing} zones={zones} busy={busy} onCancel={() => setEditing(null)} onSave={(form) => run(() => (editing === 'new' ? addAddress(form) : changeAddress(editing._id, form)), 'Address saved')} />
        : <button type="button" onClick={() => setEditing('new')} className="dx-btn-primary w-full sm:w-auto"><Plus className="w-4 h-4" aria-hidden="true" /> Add address</button>}
      {addresses.length === 0 && !editing && (
        <div className="dx-empty">
          <MapPin className="w-12 h-12 text-gold mx-auto mb-4" aria-hidden="true" />
          <h3 className="text-lg font-serif font-bold text-white mb-2">No saved addresses</h3>
          <p>Save one here to check out faster next time.</p>
        </div>
      )}
      <ul className="divide-y divide-white/10">
        {addresses.map((address) => {
          const name = address.label || address.street;
          return (
            <li key={address._id} aria-label={name} className="py-5">
              <p className="text-white font-bold dx-break">{address.label || 'Address'} {address.isDefault && <span className="dx-badge dx-badge-success ml-2">Default</span>}</p>
              <p className="text-muted text-sm dx-break mb-3">{addressText(address)}</p>
              {zones?.length > 0 && !zoneOf(zones, address.area) && <p className="text-sm text-warning mb-3">{address.area ? 'We do not deliver to this area at the moment.' : 'Choose an area, so we know the delivery fee.'}</p>}
              {removing === address._id ? (
                <div role="alert" className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-white font-bold">Remove this address?</p>
                  <button type="button" onClick={() => setRemoving(null)} className="dx-btn-ghost">Keep</button>
                  <button type="button" disabled={busy} onClick={() => run(() => removeAddress(address._id), 'Address removed')} className="dx-btn-danger">Yes, remove</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {!address.isDefault && <button type="button" disabled={busy} onClick={() => run(() => changeAddress(address._id, { isDefault: true }), 'Default address changed')} className="dx-btn-ghost">Use as default</button>}
                  <button type="button" onClick={() => setEditing(address)} aria-label={`Change ${name}`} className="dx-btn-ghost">Change</button>
                  <button type="button" onClick={() => setRemoving(address._id)} aria-label={`Remove ${name}`} className="dx-btn-ghost">Remove</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default AddressBook;
