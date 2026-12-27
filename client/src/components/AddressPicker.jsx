import { zoneOf, zoneTerms } from '../hooks/useZones';
import { addressText } from '../utils/addressText';
import AreaSelect from './AreaSelect';

/** Where to bring the order: a saved address, or another one. */
const AddressPicker = ({ saved, zones, value, invalid, onChange }) => {
  const zone = zoneOf(zones, value.area);
  const field = 'dx-input p-4 sm:p-5 font-bold shadow-inner';
  return (
    <div className="space-y-6">
      {saved.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="dx-label">Deliver to</legend>
          {[...saved, null].map((address) => {
            const id = address?._id || 'new';
            return (
              <label key={id} className={`flex items-start gap-3 p-4 min-h-[56px] rounded-2xl border-2 cursor-pointer ${value.savedId === id ? 'border-gold bg-gold/10' : 'border-white/10'}`}>
                <input type="radio" name="saved-address" checked={value.savedId === id} onChange={() => onChange({ savedId: id })} className="w-5 h-5 mt-0.5 shrink-0 accent-[#d4af37]" />
                {address
                  ? <span className="min-w-0 text-sm"><span className="block text-white font-bold">{address.label || 'Saved address'}</span><span className="block text-muted dx-break">{addressText(address)}</span></span>
                  : <span className="text-sm text-white font-bold">Another address</span>}
              </label>
            );
          })}
        </fieldset>
      )}
      {value.savedId === 'new' && (
        <div className="space-y-3">
          <label htmlFor="checkout-address" className="dx-label">Complete Address</label>
          <input id="checkout-address" type="text" autoComplete="street-address" maxLength={500} aria-invalid={invalid} className={field} placeholder={zones?.length ? 'House no, street' : 'House no, street, area, city'} value={value.address} onChange={(e) => onChange({ address: e.target.value })} />
        </div>
      )}
      {zones?.length > 0 && (value.savedId === 'new' || !zoneOf(zones, value.savedArea)) && (
        <div className="space-y-3">
          <label htmlFor="checkout-area" className="dx-label">Delivery area</label>
          <AreaSelect id="checkout-area" zones={zones} value={zone?.areas.find((a) => a.toLowerCase() === value.area.trim().toLowerCase()) || ''} onChange={(area) => onChange({ area })} invalid={invalid} describedBy="checkout-area-hint" />
        </div>
      )}
      {zones?.length > 0 && <p id="checkout-area-hint" className="text-sm text-muted ml-1">{zone ? `${zone.name}: ${zoneTerms(zone)}` : 'The delivery fee depends on your area.'}</p>}
      {value.savedId === 'new' && (
        <label className="flex items-center gap-3 min-h-[44px] text-sm text-white">
          <input type="checkbox" checked={value.keep} onChange={(e) => onChange({ keep: e.target.checked })} className="w-5 h-5 shrink-0 accent-[#d4af37]" />
          Save this address for next time
        </label>
      )}
    </div>
  );
};

export default AddressPicker;
