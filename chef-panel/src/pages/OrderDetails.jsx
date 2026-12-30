import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import OfferDialog from "../components/OfferDialog";
import ReadyDialog from "../components/ReadyDialog";
import { DishLine } from "../components/Ticket";
import { Card, LoadError, Loading, Notice, Pairs } from "../components/ui";
import { useNow } from "../hooks/useNow";
import { useOrderContext } from "../hooks/useOrderContext";
import { useTickets } from "../hooks/useTickets";
import api from "../services/api";
import { clock, customerOf, isCooking, isDelivery, isDone, isLate, isNew, nameOf, placeOf, priorityText, statusOf, waitOf } from "../utils/orderText";

// Server order statuses (server/models/Order.js) in plain kitchen language.
const STATUS = {
  PENDING: ['New'], RECEIVED: ['New'], PLACED: ['New'], CONFIRMED: ['New'], PREPARING: ['Cooking', 'brand'],
  COOKED: ['Ready', 'success'], PACKED: ['Ready', 'success'], READY: ['Ready', 'success'], READY_FOR_DELIVERY: ['Ready', 'success'],
  DISPATCHED: ['Offered to riders', 'brand'], ASSIGNED: ['Rider is coming', 'brand'], ACCEPTED: ['Rider is coming', 'brand'],
  PICKED_UP: ['On the way', 'brand'], ARRIVED: ['Rider arrived', 'brand'], DELIVERY_FAILED: ['Not delivered', 'error'],
  DELIVERED: ['Finished', 'success'], CANCELLED: ['Cancelled', 'error'],
};
const paymentText = (order) => {
  if (order.isPaid) return 'Paid';
  const method = (order.paymentMethod || '').toLowerCase();
  return method === 'cod' ? 'Cash on delivery' : method ? `${order.paymentMethod.replaceAll('_', ' ')}, not paid yet` : 'Not recorded';
};
const received = (time) => (new Date(time).toDateString() === new Date().toDateString() ? clock(time) : `${new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(time)}`);

const OrderDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { orders } = useOrderContext();
  const tickets = useTickets();
  const now = useNow();
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(null);
  const live = orders.find((order) => order._id === id);

  const load = useCallback(() => api.get(`/chef/orders/${id}`).then(({ data }) => { setLoaded(data); setError(null); }, (err) => {
    const missing = [400, 404].includes(err.response?.status);
    setError({ missing, message: missing ? 'It may have been removed.' : err.response?.data?.message || 'Check the connection and try again.' });
  }), [id]);
  // Again once it leaves the kitchen's list: it was handed over or cancelled.
  const listed = Boolean(live);
  useEffect(() => { load(); }, [load, listed]);

  const order = live || (loaded?._id === id ? loaded : null);
  const back = <Link to="/orders" aria-label="Back to the queue" className="dx-round"><ChevronLeft className="w-5 h-5" aria-hidden="true" /></Link>;
  if (!order) {
    if (!error) return <Loading label="Loading the order" />;
    return (
      <>
        <div className="flex items-center gap-3.5">{back}<h1 className="dx-title">{error.missing ? 'Order not found' : 'Order not loaded'}</h1></div>
        {error.missing ? <Notice kind="error">{error.message}</Notice> : <LoadError title="This order could not be loaded" message={error.message} onRetry={load} />}
      </>
    );
  }

  const [word, tone] = STATUS[statusOf(order)] || [statusOf(order).replaceAll('_', ' ').toLowerCase()];
  const inKitchen = isNew(order) || isCooking(order);
  const priority = priorityText(order);
  const dishes = order.orderItems || [];
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-3.5 min-w-0">
          {back}
          <h1 className="dx-huge dx-break">{nameOf(order)}</h1>
          <span className={`dx-badge ${tone ? `dx-badge-${tone}` : ''}`}>{word}</span>
          {priority && <span className="dx-badge dx-badge-error">{priority}</span>}
          {isLate(order, now) && inKitchen && <span className="dx-badge dx-badge-error">Late</span>}
        </div>
        {(inKitchen || isDone(order)) && <p className="dx-huge">{waitOf(order, now)} min</p>}
      </header>
      {order.specialInstructions && <Notice kind="error" title={`Customer note: ${order.specialInstructions}`} />}
      <div className="grid gap-4 items-start lg:grid-cols-[1fr_340px]">
        <Card title={inKitchen ? 'To prepare' : 'Dishes'}>
          {dishes.length === 0 ? <p className="text-soft">There are no dishes on this order. Ask the manager if that looks wrong.</p>
            : <ul className="space-y-3.5">{dishes.map((item, i) => <DishLine key={item._id || i} item={item} done={isDone(order) || ['ready', 'served'].includes(item.status)} busy={tickets.busy === item._id} onTick={inKitchen && item.status !== 'served' ? () => tickets.tick(order, item) : undefined} />)}</ul>}
        </Card>
        <div className="space-y-4 min-w-0">
          <Card title="Order"><Pairs rows={[['Type', placeOf(order)], ['Received', received(order.createdAt)], ['Customer', customerOf(order) || 'No name given'], ['Payment', paymentText(order)]]} /></Card>
          {isNew(order) && <button type="button" onClick={() => tickets.start(order)} disabled={!!tickets.busy} className="dx-btn-primary dx-big">{tickets.busy === order._id ? 'Saving…' : 'Start cooking'}</button>}
          {isCooking(order) && <button type="button" onClick={() => setAsking('ready')} disabled={!!tickets.busy} className="dx-btn-primary dx-big">Mark ready</button>}
          {isDone(order) && isDelivery(order) && <button type="button" onClick={() => setAsking('offer')} disabled={!!tickets.busy} className="dx-btn-primary dx-big">Offer to riders</button>}
          {inKitchen && <Link to="/availability" className="dx-btn-ghost dx-big">Dish ran out</Link>}
        </div>
      </div>
      <ReadyDialog order={asking === 'ready' ? order : null} busy={!!tickets.busy} onClose={() => setAsking(null)} onYes={async () => { const done = await tickets.ready(order); setAsking(null); if (done) navigate('/ready'); }} />
      {asking === 'offer' && <OfferDialog order={order} busy={!!tickets.busy} onClose={() => setAsking(null)} onOffer={async (note) => { if (await tickets.offer(order, note)) navigate('/ready'); }} />}
    </>
  );
};

export default OrderDetails;
