import { Utensils } from 'lucide-react';
import { money } from '../utils/money';
import { itemText } from '../utils/orderText';

/** The dishes of a cart or an order, with what each comes to. */
const OrderItems = ({ items, priceOf = (item) => item.price }) => (
  <ul className="divide-y divide-line">
    {items.map((item, i) => (
      <li key={item._id || i} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
        {item.image ? <img src={item.image} alt="" className="dx-picture w-14 h-14 rounded-2xl" /> : <span className="dx-tile w-14 h-14"><Utensils className="w-5 h-5" aria-hidden="true" /></span>}
        <p className="flex-1 min-w-0"><span className="block font-semibold dx-break">{item.qty} × {item.name}</span>{itemText(item) && <span className="block text-sm text-soft dx-break">{itemText(item)}</span>}</p>
        <span className="font-semibold whitespace-nowrap">{money(priceOf(item, i) * item.qty)}</span>
      </li>
    ))}
  </ul>
);

export default OrderItems;
