import { statusLabel } from '../utils/statusLabel';

const time = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/** Everything that happened to the order so far, newest first. */
const OrderProgress = ({ timeline, order }) => (
  <ol className="space-y-2.5">
    {[...timeline].reverse().map((step, i) => (
      <li key={`${step.status}-${step.at}`} className="flex flex-wrap justify-between gap-x-4 text-[15px]"><span className={i === 0 ? 'font-semibold' : 'text-soft'}>{statusLabel(step.status, order)}</span><time dateTime={step.at} className="text-soft">{time(step.at)}</time></li>
    ))}
  </ol>
);

export default OrderProgress;
