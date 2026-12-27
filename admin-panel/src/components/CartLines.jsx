import { Minus, Plus, Trash2 } from 'lucide-react';
import { rupees } from '../utils/orderText';

/** The dishes chosen so far, with how many and a note for the kitchen. */
const CartLines = ({ cart, quote, onChange }) => (cart.length === 0 ? <p className="dx-empty">Tap a dish to add it.</p> : (
  <ul className="divide-y divide-white/5 max-h-[40dvh] overflow-y-auto">
    {cart.map((line, i) => (
      <li key={line.key} className="py-3 space-y-2">
        <div className="flex justify-between gap-3">
          <div className="min-w-0">
            <p className="text-soft-white font-semibold break-words">{line.product.name}{line.variantName ? ` (${line.variantName})` : ''}</p>
            {line.selectedOptions.length > 0 && <p className="text-sm text-muted break-words">{line.selectedOptions.map((o) => o.optionName).join(', ')}</p>}
          </div>
          <p className="text-soft-white shrink-0">{quote?.items[i] ? rupees(quote.items[i].price * line.qty) : '…'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label={line.qty === 1 ? `Remove ${line.product.name}` : `One less ${line.product.name}`} onClick={() => onChange(line.key, { qty: line.qty - 1 })} className="dx-btn-ghost !p-0 w-11 h-11">{line.qty === 1 ? <Trash2 className="w-4 h-4" aria-hidden="true" /> : <Minus className="w-4 h-4" aria-hidden="true" />}</button>
          <span className="w-8 text-center font-bold text-soft-white" aria-live="polite">{line.qty}</span>
          <button type="button" aria-label={`One more ${line.product.name}`} onClick={() => onChange(line.key, { qty: line.qty + 1 })} className="dx-btn-ghost !p-0 w-11 h-11"><Plus className="w-4 h-4" aria-hidden="true" /></button>
          <input aria-label={`Note for ${line.product.name}`} placeholder="Note" maxLength={300} value={line.notes} onChange={(e) => onChange(line.key, { notes: e.target.value })} className="dx-input flex-1 min-w-0" />
        </div>
      </li>
    ))}
  </ul>
));

export default CartLines;
