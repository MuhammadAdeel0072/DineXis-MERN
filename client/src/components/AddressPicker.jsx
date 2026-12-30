import { Plus } from 'lucide-react';
import { zoneOf, zoneTerms } from '../hooks/useZones';
import { addressText } from '../utils/addressText';
import AreaSelect from './AreaSelect';
import { Choice } from './ui';

/** Where to bring the order: a saved address, or another one. */
const AddressPicker = ({ saved, zones, value, invalid, onChange }) => {
  const zone = zoneOf(zones, value.area);
  const isNew = value.savedId === 'new';
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="font-bold mb-3">Deliver to</legend>
        <div className="space-y-3">
          {saved.map((address) => <Choice key={address._id} name="saved-address" title={address.label || 'Saved address'} text={addressText(address)} checked={value.savedId === address._id} onChange={() => onChange({ savedId: address._id })} />)}
        </div>
        {saved.length > 0 && !isNew && <button type="button" onClick={() => onChange({ savedId: 'new' })} className="dx-link mt-2 px-3"><Plus className="w-5 h-5" aria-hidden="true" />Add an address</button>}
        {isNew && (
          <div className={saved.length ? 'mt-5' : ''}>
            <label htmlFor="checkout-address" className="dx-label">Complete address</label>
            <input id="checkout-address" type="text" autoComplete="street-address" maxLength={500} aria-invalid={invalid && !value.address} className="dx-input" placeholder={zones?.length ? 'House, street, landmark' : 'House, street, area, city'} value={value.address} onChange={(e) => onChange({ address: e.target.value })} />
          </div>
        )}
      </fieldset>
      {zones?.length > 0 && (isNew || !zoneOf(zones, value.savedArea)) && (
        <div>
          <label htmlFor="checkout-area" className="dx-label">Delivery area</label>
          <AreaSelect id="checkout-area" zones={zones} value={zone?.areas.find((a) => a.toLowerCase() === value.area.trim().toLowerCase()) || ''} onChange={(area) => onChange({ area })} invalid={invalid && !zone} describedBy="checkout-area-hint" />
        </div>
      )}
      {zones?.length > 0 && <p id="checkout-area-hint" className="dx-hint !-mt-3">{zone ? `${zone.name}: ${zoneTerms(zone)}` : 'The delivery fee depends on your area.'}</p>}
      {isNew && (
        <label className="flex items-center gap-3 min-h-[44px] cursor-pointer"><input type="checkbox" checked={value.keep} onChange={(e) => onChange({ keep: e.target.checked })} className="dx-check" />Save this address for next time</label>
      )}
    </div>
  );
};

export default AddressPicker;
