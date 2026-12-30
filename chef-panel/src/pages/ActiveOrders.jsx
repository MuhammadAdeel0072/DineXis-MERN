import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ReadyDialog from "../components/ReadyDialog";
import Ticket, { TicketDishes } from "../components/Ticket";
import { Chips, Empty, LoadError, Loading } from "../components/ui";
import { useNow } from "../hooks/useNow";
import { useOrderContext } from "../hooks/useOrderContext";
import { useTickets } from "../hooks/useTickets";
import { isCooking, isNew, isUrgent, sentAt } from "../utils/orderText";

const FILTERS = [['all', 'All', () => true], ['cooking', 'Cooking', isCooking], ['new', 'New', isNew], ['urgent', 'Urgent', isUrgent]];

/** What to cook. Urgent and VIP orders come first, then whoever waits longest. */
const ActiveOrders = () => {
  const { orders, loading, error, refreshOrders } = useOrderContext();
  const tickets = useTickets();
  const now = useNow();
  const [filter, setFilter] = useState('all');
  const [asking, setAsking] = useState(null);
  const wall = useSearchParams()[0].get('view') === 'wall';

  if (loading) return <Loading label="Loading the queue" />;
  if (error) return <LoadError title="The queue could not be loaded" message={error} onRetry={refreshOrders} />;

  const open = orders.filter((order) => isNew(order) || isCooking(order))
    .sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a)) || new Date(sentAt(a)) - new Date(sentAt(b)));
  const shown = wall ? open : open.filter(FILTERS.find(([id]) => id === filter)[2]);
  const empty = open.length === 0;

  return (
    <>
      <h1 className="sr-only">Queue</h1>
      {!wall && !empty && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Chips label="Which orders" value={filter} onChange={setFilter} options={FILTERS.map(([id, label, test]) => [id, `${label} ${open.filter(test).length}`])} />
          <p className="flex items-center gap-5 dx-text text-soft">
            <Link to="/orders?view=wall" className="dx-link hidden 2xl:inline-flex">Wall display</Link>
            {open.some(isUrgent) ? 'Urgent first, then longest wait' : 'Longest wait first'}
          </p>
        </div>
      )}
      {shown.length === 0 ? (
        <Empty title={empty ? 'All caught up' : 'Nothing here'} action={!empty && <button type="button" onClick={() => setFilter('all')} className="dx-btn-ghost mt-3">Show all orders</button>}>
          {empty ? 'New orders appear here with a sound.' : 'No order fits this choice.'}
        </Empty>
      ) : (
        <div className={`flex-1 grid gap-4 max-md:content-start md:auto-rows-[minmax(min-content,1fr)] md:grid-cols-2 lg:grid-cols-3 ${wall ? 'xl:grid-cols-5 xl:gap-5' : '2xl:grid-cols-4'}`}>
          {shown.map((order) => (
            <Ticket key={order._id} order={order} now={now} action={isCooking(order)
              ? <button type="button" onClick={() => setAsking(order._id)} disabled={!!tickets.busy} className="dx-btn-primary dx-big">Mark ready</button>
              : <button type="button" onClick={() => tickets.start(order)} disabled={!!tickets.busy} aria-busy={tickets.busy === order._id} className="dx-btn-ghost dx-big">{tickets.busy === order._id ? 'Saving…' : 'Start cooking'}</button>}>
              <TicketDishes order={order} tickets={tickets} />
            </Ticket>
          ))}
        </div>
      )}
      <ReadyDialog order={open.find((order) => order._id === asking)} busy={tickets.busy === asking} onClose={() => setAsking(null)}
        onYes={async () => { await tickets.ready(open.find((order) => order._id === asking)); setAsking(null); }} />
    </>
  );
};

export default ActiveOrders;
