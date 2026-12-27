import { statusLabel } from '../utils/statusLabel';

const time = (at) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Everything that happened to the order so far, newest first. */
const OrderProgress = ({ timeline, order }) => (
  <ol className="space-y-3">
    {[...timeline].reverse().map((step, i) => (
      <li key={`${step.status}-${step.at}`} className="flex flex-wrap justify-between gap-x-4 text-sm">
        <span className={i === 0 ? 'text-white font-bold' : 'text-muted'}>{statusLabel(step.status, order)}</span>
        <time dateTime={step.at} className="text-muted">{time(step.at)}</time>
      </li>
    ))}
  </ol>
);

export default OrderProgress;
