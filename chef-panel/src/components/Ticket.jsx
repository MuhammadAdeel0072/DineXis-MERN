import { AlertTriangle, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { nameOf, placeOf, priorityText, stateOf, waitOf } from '../utils/orderText';

/** What the guest asked for, in red: it may be an allergy. */
export const Wish = ({ children, className = '' }) => (
  <p className={`flex items-start gap-2 px-3 py-2 rounded-xl bg-danger-bg text-danger dx-text ${className}`}><AlertTriangle className="w-5 h-5 mt-0.5 md:mt-1 shrink-0" aria-hidden="true" /><span className="dx-break">{children}</span></p>
);

const detailsOf = (item) => [item.variantName, ...(item.selectedOptions || []).map((option) => option.optionName)].filter(Boolean).join(' · ');

/** One dish: how many, or a tick once it is done. Pressing it changes that. */
export const DishLine = ({ item, done = item.status === 'ready', onTick, busy, tight = false }) => {
  const meta = detailsOf(item);
  const metaId = item._id && `dish-${item._id}`;
  const inside = (
    <>
      <span aria-hidden="true" className={`w-11 h-11 shrink-0 rounded-[14px] inline-flex items-center justify-center dx-name transition duration-200 ${done ? 'bg-ok text-card' : 'bg-tint border border-edge'} ${busy ? 'animate-pulse' : ''}`}>{done ? <Check className="w-[26px] h-[26px]" /> : item.qty}</span>
      <span className="min-w-0 text-left">
        <span className={`block dx-name dx-break ${done ? 'text-soft' : ''}`}>{done && `${item.qty} × `}{item.name}</span>
        {(meta || item.round > 1) && <span id={metaId} className="block dx-text text-soft dx-break">{meta}{item.round > 1 && <span className="font-semibold text-rust">{meta && ' · '}Added later</span>}</span>}
      </span>
    </>
  );
  return (
    <li className={tight ? '' : 'space-y-1.5'}>
      {onTick ? (
        <button type="button" onClick={onTick} disabled={busy || !item._id} aria-pressed={done} aria-describedby={meta ? metaId : undefined} aria-label={`${item.name}: ${done ? 'ready, tap to mark preparing' : 'pending, tap to mark ready'}`} className="w-full flex items-center gap-3 rounded-2xl hover:bg-tint/70 min-h-[52px]">{inside}</button>
      ) : <div className="flex items-center gap-3 min-h-[44px]">{inside}</div>}
      {item.notes && <Wish>{item.notes}</Wish>}
    </li>
  );
};

const HEAD = {
  late: ['bg-danger text-card', 'Late'], soon: ['bg-gold text-[#2b1b10]', 'Due soon'],
  cook: ['bg-peach text-ink', 'Cooking'], new: ['bg-sand text-ink', 'New'], ready: ['bg-ok-bg text-ink', 'Ready'],
};

/** One order on the wall: who, how long, and what to cook. The colour says how urgent it is. */
const Ticket = ({ order, now, children, action }) => {
  const state = stateOf(order, now);
  const [colours, word] = HEAD[state];
  const priority = priorityText(order);
  return (
    <article aria-label={`Order ${nameOf(order)}`} className={`flex flex-col min-w-0 rounded-3xl bg-card overflow-hidden ${state === 'late' ? 'border-[3px] border-danger' : 'border border-line'}`}>
      <header className={`flex items-start justify-between gap-3 px-[18px] py-3.5 ${colours}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="dx-name dx-break"><Link to={`/orders/${order._id}`} className="hover:underline underline-offset-4">{nameOf(order)}</Link></h2>
            {priority && <span className="px-2.5 py-0.5 rounded-full bg-card text-ink text-[13px] font-semibold">{priority}</span>}
          </div>
          <p className="dx-text">{placeOf(order)}</p>
        </div>
        <p className="text-right shrink-0"><span className="block dx-num">{waitOf(order, now)} min</span><span className="block text-[13px] font-semibold">{word}</span></p>
      </header>
      <div className="flex-1 flex flex-col gap-4 p-[18px]">{children}</div>
      {action && <div className="px-[18px] pb-[18px]">{action}</div>}
    </article>
  );
};

/** The dishes of a ticket in the queue, with the guest's own note on top. */
export const TicketDishes = ({ order, tickets }) => (
  <>
    {order.specialInstructions && <Wish>{order.specialInstructions}</Wish>}
    <ul className="space-y-3">{(order.orderItems || []).map((item, i) => <DishLine key={item._id || i} item={item} busy={tickets.busy === item._id} onTick={() => tickets.tick(order, item)} />)}</ul>
  </>
);

export default Ticket;
