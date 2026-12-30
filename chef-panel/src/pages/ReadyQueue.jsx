import { useState } from "react";
import OfferDialog from "../components/OfferDialog";
import Ticket, { DishLine } from "../components/Ticket";
import { Empty, LoadError, Loading } from "../components/ui";
import { useNow } from "../hooks/useNow";
import { useOrderContext } from "../hooks/useOrderContext";
import { useTickets } from "../hooks/useTickets";
import { customerOf, isDelivery, isDone, waitOf } from "../utils/orderText";

/** Cooked, and waiting for a rider or for the guest. */
const ReadyQueue = () => {
  const { orders, loading, error, refreshOrders } = useOrderContext();
  const tickets = useTickets();
  const now = useNow();
  const [offering, setOffering] = useState(null);

  if (loading) return <Loading label="Loading the ready orders" />;
  if (error) return <LoadError title="The ready orders could not be loaded" message={error} onRetry={refreshOrders} />;

  const ready = orders.filter(isDone).sort((a, b) => waitOf(b, now) - waitOf(a, now));
  const order = ready.find((o) => o._id === offering);
  return (
    <>
      <h1 className={ready.length ? 'dx-name' : 'sr-only'}>Waiting to be collected</h1>
      {ready.length === 0 ? <Empty title="Nothing is waiting">Orders appear here once they are cooked.</Empty> : (
        <div className="flex-1 grid gap-4 max-md:content-start md:auto-rows-[minmax(min-content,1fr)] md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {ready.map((o) => (
            <Ticket key={o._id} order={o} now={now} action={isDelivery(o)
              ? <button type="button" onClick={() => setOffering(o._id)} disabled={!!tickets.busy} className="dx-btn-primary dx-big">Offer to riders</button>
              : <p className="min-h-16 flex items-center justify-center text-center dx-text text-soft">Handed over at the counter</p>}>
              {customerOf(o) && <p className="dx-text text-soft dx-break">{customerOf(o)}</p>}
              <ul className="space-y-3">{(o.orderItems || []).map((item, i) => <DishLine key={item._id || i} item={item} done />)}</ul>
            </Ticket>
          ))}
        </div>
      )}
      {order && <OfferDialog key={order._id} order={order} busy={tickets.busy === order._id} onClose={() => setOffering(null)} onOffer={async (note) => { if (await tickets.offer(order, note)) setOffering(null); }} />}
    </>
  );
};

export default ReadyQueue;
