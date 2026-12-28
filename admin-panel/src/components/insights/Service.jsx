import { useInsight } from '../../hooks/useInsight';
import { minutes, num, pct, plural, rs } from '../../utils/insightText';
import { Bars, ChartPanel, Delta, Empty, Figure, Figures, Frame, Panel, Table } from './parts';
import { Columns } from './charts';

const share = (part, whole) => (whole > 0 ? part / whole : null);
const hour = (h) => `${String(h).padStart(2, '0')}:00`;

const Service = ({ query }) => {
  const state = useInsight(`service?${query}`);
  return (
    <Frame state={state}>{({ now, before }) => {
      if (!now.orders && !now.kitchen.count) return <Empty title="No orders in this period">Choose a longer period to see how fast and how reliable your service is.</Empty>;
      const slowest = [...now.byHour].filter((h) => h.count >= 3).sort((a, b) => b.median - a.median)[0];
      return (
        <>
          <div className="ins-panel overflow-hidden"><Figures>
            <Figure label="Time to cook" about="From when the kitchen starts an order until it is ready. Half of all orders were faster than this, half slower." value={minutes(now.kitchen.median)}><Delta now={now.kitchen.median} before={before.kitchen.median} good="down" format={minutes} /></Figure>
            <Figure label="Time to deliver" about="From the order to the guest's door. Half of all deliveries were faster than this, half slower." value={minutes(now.delivery.median)}><Delta now={now.delivery.median} before={before.delivery.median} good="down" format={minutes} /></Figure>
            <Figure label="Late deliveries" about="Deliveries that arrived after the time the guest was shown." value={pct(share(now.delivery.late, now.delivery.promised))}>{now.delivery.promised ? <Delta now={share(now.delivery.late, now.delivery.promised)} before={share(before.delivery.late, before.delivery.promised)} good="down" points /> : <span className="text-sm text-muted">No deliveries with a promised time</span>}</Figure>
            <Figure label="Cancelled orders" value={pct(share(now.cancelled, now.orders), 1)}><Delta now={share(now.cancelled, now.orders)} before={share(before.cancelled, before.orders)} good="down" points /></Figure>
          </Figures></div>

          <ChartPanel title="How long cooking takes, by hour" note={slowest && now.byHour.length > 1 ? `Slowest around ${hour(slowest.hour)}, when a usual order takes ${minutes(slowest.median)}.` : undefined}
            table={<Table label="Cooking time by hour" heads={['Hour', 'Usual time', 'Orders']} rows={now.byHour.map((h) => ({ key: h.hour, cells: [hour(h.hour), minutes(h.median), num(h.count)] }))} />}>
            {now.byHour.length ? <Columns title="Minutes to cook by hour of the day" height={240} points={now.byHour.map((h) => ({ ...h, x: hour(h.hour) }))} x="x" y="median" name="to cook" format={minutes} tip={{ title: (p) => `Orders started from ${p.x}`, note: (p) => plural(p.count, 'order') }} />
              : <p className="py-10 text-center text-sm text-muted">The kitchen screen times an order when a cook taps Start and Ready. No order was timed in this period.</p>}
          </ChartPanel>

          <div className="grid lg:grid-cols-2 gap-6">
            <Panel title="Why orders were cancelled" note={now.cancelled ? `${plural(now.cancelled, 'order')} worth ${rs(now.cancelledValue)}.` : undefined}>
              <Bars color="var(--viz-before)" empty="No orders were cancelled. Well done." rows={now.reasons.slice(0, 6).map((r) => ({ key: r.reason, label: r.reason, value: r.count, text: plural(r.count, 'order'), note: <span>{rs(r.value)}</span> }))} />
            </Panel>
            <Panel title="Why deliveries failed" note={now.failed ? `${now.failed} of ${plural(now.failed + now.delivery.count, 'attempt')} did not reach the guest.` : undefined}>
              <Bars color="var(--viz-before)" empty={now.delivery.count ? 'Every delivery arrived.' : 'There were no deliveries.'} rows={now.failures.map((r) => ({ key: r.reason, label: r.reason, value: r.count, text: plural(r.count, 'time') }))} />
            </Panel>
          </div>
        </>
      );
    }}</Frame>
  );
};

export default Service;
