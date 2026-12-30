import { Minus, Plus, Trash2 } from 'lucide-react';
import { rupees } from '../utils/orderText';

/** The dishes chosen so far, with how many and a note for the kitchen. */
const CartLines = ({ cart, quote, onChange }) => (cart.length === 0 ? <p className="dx-empty !py-8">Tap a dish to add it.</p> : (
  <ul className="divide-y divide-line max-h-[40dvh] overflow-y-auto">
    {cart.map((line, i) => (
      <li key={line.key} className="py-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex-1 min-w-[7rem]">
            <p className="font-semibold text-[15px] dx-break">{line.product.name}</p>
            <p className="text-sm text-soft dx-break">{[line.variantName, ...line.selectedOptions.map((o) => o.optionName)].filter(Boolean).join(', ') || 'Regular'}</p>
          </div>
          <div className="flex items-center rounded-full bg-tint">
            <button type="button" aria-label={line.qty === 1 ? `Remove ${line.product.name}` : `One less ${line.product.name}`} onClick={() => onChange(line.key, { qty: line.qty - 1 })} className="w-11 h-11 rounded-full inline-flex items-center justify-center hover:bg-sand">{line.qty === 1 ? <Trash2 className="w-4 h-4" aria-hidden="true" /> : <Minus className="w-4 h-4" aria-hidden="true" />}</button>
            <span className="w-7 text-center font-semibold" aria-live="polite">{line.qty}</span>
            <button type="button" aria-label={`One more ${line.product.name}`} onClick={() => onChange(line.key, { qty: line.qty + 1 })} className="w-11 h-11 rounded-full inline-flex items-center justify-center bg-brand text-on-brand hover:brightness-95"><Plus className="w-4 h-4" aria-hidden="true" /></button>
          </div>
          <p className="font-semibold text-[15px] min-w-[4.5rem] text-right">{quote?.items[i] ? rupees(quote.items[i].price * line.qty) : '…'}</p>
        </div>
        <input aria-label={`Note for ${line.product.name}`} placeholder="Note" maxLength={300} value={line.notes} onChange={(e) => onChange(line.key, { notes: e.target.value })} className="dx-input !min-h-11 !py-1.5" />
      </li>
    ))}
  </ul>
));

export default CartLines;
