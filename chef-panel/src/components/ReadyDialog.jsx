import { Answer, Notice, Sheet } from './ui';
import { DishLine } from './Ticket';
import { nameOf } from '../utils/orderText';

/** The last look before an order leaves the stove. */
const ReadyDialog = ({ order, busy, onYes, onClose }) => {
  const dishes = order?.orderItems || [];
  const open = dishes.filter((item) => item.status !== 'ready').length;
  return (
    <Sheet open={!!order} title={order ? `Is ${nameOf(order)} ready?` : ''} onClose={() => { if (!busy) onClose(); }}>
      {order?.specialInstructions && <Notice kind="error" className="mb-4">{order.specialInstructions}</Notice>}
      <ul className="space-y-4">{dishes.map((item, i) => <DishLine key={item._id || i} item={item} />)}</ul>
      {open > 0 && <p className="dx-text text-soft mt-4">{open === 1 ? '1 dish is not ticked yet.' : `${open} dishes are not ticked yet.`}</p>}
      <Answer no="Not yet" yes="Yes, ready" busy={busy} onNo={onClose} onYes={onYes} />
    </Sheet>
  );
};

export default ReadyDialog;
