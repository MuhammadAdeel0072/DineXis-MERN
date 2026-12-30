import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Navigation, Phone, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import FailureForm from '../components/FailureForm';
import { BackHeader, Bottom, Contact, Line, Ltr, OrderHeader, Steps } from '../components/parts';
import RouteMap from '../components/RouteMap';
import { Card, Notice, Pairs, Sheet } from '../components/ui';
import { useAction } from '../hooks/useAction';
import { useCash } from '../hooks/useCash';
import { useRider } from '../hooks/useRider';
import { useRoute } from '../hooks/useRoute';
import { useSettings } from '../hooks/useSettings';
import { dateTime } from '../utils/dates';
import { STATUS, addressOf, cashDue, countOf, customerOf, directionsTo, directionsToRestaurant, isActive, isReady, kmOf, nameOf, payText, rupees } from '../utils/order';

/** "already paid" as a line of its own: with a capital letter. */
const Paid = ({ order }) => <span className="inline-block first-letter:uppercase">{payText(order, useTranslation().t)}</span>;
const itemText = (item) => [item.variantName, ...(item.selectedOptions || []).map((option) => option.optionName)].filter(Boolean).join(', ');
const Directions = ({ href, primary, children }) => href && <a href={href} target="_blank" rel="noopener noreferrer" className={`${primary ? 'dx-btn-primary' : 'dx-btn-ghost'} dx-big`}><Navigation className="w-5 h-5" aria-hidden="true" />{children}</a>;

const Customer = ({ order }) => {
  const { t } = useTranslation();
  return (
    <section aria-label={t('Customer')} className="dx-card p-4 space-y-1">
      <h2 className="dx-name dx-break">{customerOf(order) || t('Customer')}</h2>
      <p className="text-soft dx-break">{addressOf(order) || t('No address was given')}</p>
      {order.specialInstructions && <p className="font-semibold dx-break">“{order.specialInstructions}”</p>}
    </section>
  );
};

/** What is in the bag, what it costs and what happened when. */
const More = ({ order, open }) => {
  const { t } = useTranslation();
  return (
    <details open={open} className="dx-card px-4 py-1.5">
      <summary className="dx-link !flex !justify-start">{t('Order details')}</summary>
      <div className="space-y-4 pt-2 pb-3">
        <ul className="space-y-2 text-[15px]">{(order.orderItems || []).map((item, i) => <li key={item._id || i} className="flex justify-between gap-4"><span className="min-w-0 dx-break"><bdi>{item.qty} × {item.name}</bdi>{itemText(item) && <span className="block text-sm text-soft">{itemText(item)}</span>}</span><Ltr className="font-semibold shrink-0">{rupees(item.price * item.qty)}</Ltr></li>)}</ul>
        <Pairs rows={[[t('Payment'), <Paid key="paid" order={order} />], [t('Total'), <Ltr key="total">{rupees(order.totalPrice)}</Ltr>, true]]} />
        {order.statusHistory?.length > 0 && <ol className="space-y-1.5 text-sm text-soft border-t border-line pt-3">{order.statusHistory.filter((entry) => STATUS[entry.status] && entry.timestamp).map((entry, i) => <li key={i} className="flex justify-between gap-4"><span>{t(STATUS[entry.status][0])}</span><time dateTime={new Date(entry.timestamp).toISOString()}>{dateTime(entry.timestamp)}</time></li>)}</ol>}
      </div>
    </details>
  );
};

/** Step 1. The order may be free, or already given to this rider. */
const ToKitchen = ({ order, busy, act }) => {
  const { t } = useTranslation();
  const { claim, accept, batchToRoute } = useRider();
  const km = kmOf(order);
  const free = isReady(order);
  return (
    <>
      <Customer order={order} />
      <Pairs rows={[...(km === null ? [] : [[t('Distance'), t('{{n}} km', { n: km.toFixed(1) })]]), [t('Payment'), <Paid key="paid" order={order} />], [t('Items'), countOf(order), true]]} />
      <Notice kind="info">{t('The food is ready in the kitchen.')}</Notice>
      <More order={order} />
      <Bottom>
        {free ? <button type="button" disabled={busy} aria-busy={busy} onClick={() => act(() => (order.onRoute ? batchToRoute : claim)(order._id), t('The order is yours'))} className="dx-btn-primary dx-big">{busy ? t('Saving…') : t('Accept order')}</button>
          : <button type="button" disabled={busy} aria-busy={busy} onClick={() => act(() => accept(order._id))} className="dx-btn-primary dx-big">{busy ? t('Saving…') : t('Accept')}</button>}
      </Bottom>
    </>
  );
};

const PickUp = ({ order, busy, act }) => {
  const { t } = useTranslation();
  const { pickup } = useRider();
  const [ticked, setTicked] = useState(() => new Set());
  const items = order.orderItems || [];
  const left = items.length - ticked.size;
  const tick = (i) => setTicked((now) => { const next = new Set(now); if (!next.delete(i)) next.add(i); return next; });
  return (
    <>
      <h2 className="dx-num">{t('Check every item before you leave')}</h2>
      <ul className="dx-card px-4 py-2">
        {items.map((item, i) => (
          <li key={item._id || i}><label className="flex items-center gap-3.5 min-h-14 py-2 cursor-pointer">
            <input type="checkbox" checked={ticked.has(i)} onChange={() => tick(i)} className="dx-check" />
            <span className="min-w-0 dx-break font-semibold"><bdi>{item.qty} × {item.name}</bdi>{(itemText(item) || item.notes) && <span className="block text-sm text-soft font-medium"><Line parts={[itemText(item), item.notes]} /></span>}</span>
          </label></li>
        ))}
      </ul>
      {order.chefFeedback && <Notice kind="warning" title={t('Kitchen note')}>{order.chefFeedback}</Notice>}
      <Bottom>
        {left > 0 && <p className="text-sm text-soft text-center" role="status">{left === 1 ? t('1 item is not ticked yet') : t('{{n}} items are not ticked yet', { n: left })}</p>}
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => act(() => pickup(order._id))} className="dx-btn-primary dx-big">{busy ? t('Saving…') : t('Picked up, start delivery')}</button>
      </Bottom>
    </>
  );
};

const Drive = ({ order, busy, act, onFail }) => {
  const { t } = useTranslation();
  const { arrive, location } = useRider();
  const { route, next, failed, again } = useRoute([order], location);
  return (
    <>
      <RouteMap stops={[order]} riderLoc={location} route={route} className="h-[26dvh] min-h-44">
        {next && <p className="absolute top-3 right-3 z-[1000] px-4 py-2 rounded-full bg-card shadow-card font-semibold text-sm"><Line parts={[t('{{n}} min', { n: next.minutes }), t('{{n}} km', { n: next.km })]} /></p>}
      </RouteMap>
      {failed && <button type="button" onClick={again} className="dx-link"><RotateCcw className="w-4 h-4" aria-hidden="true" />{t('Work out the route again')}</button>}
      <Customer order={order} />
      <Directions href={directionsTo(order)}>{t('Open directions')}</Directions>
      <Contact order={order} />
      <More order={order} />
      <Bottom>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => act(() => arrive(order._id))} className="dx-btn-primary dx-big">{busy ? t('Saving…') : t('I have arrived')}</button>
        <button type="button" disabled={busy} onClick={onFail} className="dx-link">{t('Could not deliver')}</button>
      </Bottom>
    </>
  );
};

const HandOver = ({ order, busy, onAsk, onFail }) => {
  const { t } = useTranslation();
  const due = cashDue(order);
  return (
    <>
      <section className="rounded-3xl bg-peach p-5 text-center">
        <p className="font-semibold">{due ? t('Collect in cash') : t('Payment')}</p>
        <p className={`${due ? 'dx-huge' : 'dx-title'} dx-break mt-2`}>{due ? <Ltr>{rupees(due)}</Ltr> : <Paid order={order} />}</p>
      </section>
      <Customer order={order} />
      <Contact order={order} />
      <Notice kind="info">{t('Check the name before you hand over the order.')}</Notice>
      <More order={order} />
      <Bottom>
        <button type="button" disabled={busy} onClick={onAsk} className="dx-btn-primary dx-big">{due ? t('I have {{amount}}', { amount: rupees(due) }) : t('Order handed over')}</button>
        {!order.codCollected && <button type="button" disabled={busy} onClick={onFail} className="dx-link">{t('Could not deliver')}</button>}
      </Bottom>
    </>
  );
};

/** Straight after the hand-over. */
const Delivered = () => {
  const { t } = useTranslation();
  const { myOrders, stats } = useRider();
  const { data: cash } = useCash();
  const { businessPhone } = useSettings();
  const next = myOrders.find(isActive);
  return (
    <>
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-10" role="status">
        <span className="dx-rise inline-flex items-center justify-center w-28 h-28 rounded-full bg-ok-bg text-ok"><Check className="w-14 h-14" aria-hidden="true" /></span>
        <h1 className="dx-huge !text-[2.25rem]">{t('Delivered')}</h1>
        <p className="text-soft">{t('{{n}} today', { n: stats?.completedToday ?? 0 })}{cash && ` · ${t('{{amount}} cash to hand in', { amount: rupees(cash.cashInHand) })}`}</p>
        <p className="text-sm text-soft">{t('This cannot be undone.')}</p>
        {businessPhone && <a href={`tel:${businessPhone.replace(/[^0-9+]/g, '')}`} className="dx-btn-ghost"><Phone className="w-5 h-5" aria-hidden="true" />{t('Something wrong? Call the restaurant')}</a>}
      </div>
      <Bottom><Link to={next ? `/orders/${next._id}` : '/orders?tab=ready'} className="dx-btn-primary dx-big">{t('Next delivery')}</Link></Bottom>
    </>
  );
};

const Reported = ({ order }) => {
  const { t } = useTranslation();
  const { location } = useRider();
  const { businessAddress } = useSettings();
  const { route, next } = useRoute([], location, true);
  return (
    <>
      <BackHeader to="/orders" label={t('Back to deliveries')} title={t('Reported')} />
      <Notice kind="warning" title={t('Bring {{order}} back to the restaurant', { order: nameOf(order) })}>{t('A manager decides what happens next.')}</Notice>
      <RouteMap restaurant riderLoc={location} route={route} className="h-[38dvh] min-h-56" />
      <p className="dx-name dx-break">{businessAddress || t('The restaurant')}{next && `, ${t('{{n}} km', { n: next.km })}`}</p>
      <More order={order} />
      <Bottom><Directions primary href={directionsToRestaurant(businessAddress)}>{t('Directions to the restaurant')}</Directions><Link to="/orders" className="dx-btn-ghost dx-big">{t('My deliveries')}</Link></Bottom>
    </>
  );
};

const Delivery = ({ id }) => {
  const { t } = useTranslation();
  const { myOrders, availableOrders, deliver, refreshData } = useRider();
  const { busy: running, run } = useAction();
  const [asking, setAsking] = useState(false);
  const [failing, setFailing] = useState(false);
  const [end, setEnd] = useState(null); // 'delivered' | 'reported', until the page is left
  const order = [...myOrders, ...availableOrders].find((o) => o._id === id);
  const busy = Boolean(running);
  const act = (work, done) => run('step', work, done);

  if (end === 'delivered') return <Delivered />;
  if (!order) {
    return (
      <>
        <BackHeader to="/orders" label={t('Back to deliveries')} title={t('Order not found')} />
        <Notice kind="warning" action={<button type="button" onClick={refreshData} className="dx-btn-ghost dx-small">{t('Try again')}</button>}>{t('This order is not with you. It may be with another rider, or taken back by the office.')}</Notice>
        <Link to="/orders" className="dx-btn-primary dx-big">{t('My deliveries')}</Link>
      </>
    );
  }
  if (end === 'reported' || order.status === 'DELIVERY_FAILED') return <Reported order={order} />;
  if (failing && ['PICKED_UP', 'ARRIVED'].includes(order.status)) return <FailureForm order={order} onBack={() => setFailing(false)} onDone={() => { setEnd('reported'); toast.success(t('Reported')); }} />;

  const due = cashDue(order);
  const confirm = async () => { if (await act(() => deliver(id, Boolean(due)))) setEnd('delivered'); setAsking(false); };
  const step = isReady(order) || order.status === 'ASSIGNED' ? 0 : { ACCEPTED: 1, PICKED_UP: 2, ARRIVED: 3 }[order.status];
  const props = { order, busy, act, onFail: () => setFailing(true), onAsk: () => setAsking(true) };
  const Step = [ToKitchen, PickUp, Drive, HandOver][step];
  return (
    <>
      <OrderHeader order={order} />
      {Step ? <><Steps at={step} /><Step {...props} /></> : (
        <>
          <Card title={customerOf(order) || t('Customer')}><p className="text-soft">{order.shippingAddress?.area && `${order.shippingAddress.area}. `}{t('The address is hidden: this order is finished.')}</p></Card>
          <More order={order} open />
        </>
      )}
      <Sheet open={asking} title={t('Is {{order}} delivered?', { order: nameOf(order) })} onClose={() => { if (!busy) setAsking(false); }}>
        <Pairs rows={[[t('Customer'), customerOf(order) || t('Customer')], [due ? t('Cash received') : t('Payment'), due ? <Ltr key="cash">{rupees(due)}</Ltr> : <Paid key="paid" order={order} />, true]]} />
        <p className="dx-hint !mt-4">{t('This cannot be undone.')}</p>
        <div className="flex flex-col gap-3 mt-4">
          <button type="button" onClick={confirm} disabled={busy} aria-busy={busy} className="dx-btn-primary dx-big">{busy ? t('Saving…') : t('Yes, delivered')}</button>
          <button type="button" onClick={() => setAsking(false)} disabled={busy} className="dx-btn-ghost dx-big">{t('Go back')}</button>
        </div>
      </Sheet>
    </>
  );
};

/** Each order starts fresh: ticks and open questions belong to one order. */
const OrderDetails = () => {
  const { id } = useParams();
  return <Delivery key={id} id={id} />;
};

export default OrderDetails;
