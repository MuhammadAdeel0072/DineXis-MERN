import { Bike, House, Store } from 'lucide-react';

// A drawing, not a live map: the server does not share where the rider is.
const STREETS = ['M0 62H400', 'M0 168H400', 'M0 262H400', 'M0 372H400', 'M48 0V430', 'M118 0V262', 'M206 0V430', 'M292 0V168', 'M342 0V430', 'M250 262V430'];
const Pin = ({ x, y, icon: Icon, on }) => <span className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full border-[3px] border-card ${on ? 'bg-brand text-on-brand transition-all duration-700' : 'bg-night text-cream'}`} style={{ left: `${x / 4}%`, top: `${y / 4.3}%` }}><Icon className="w-5 h-5" /></span>;

const RouteDrawing = ({ riding, arrived }) => (
  <div aria-hidden="true" className="relative w-full aspect-[400/430] max-h-[420px] md:aspect-auto md:max-h-none md:h-full md:min-h-[380px] lg:h-[360px] lg:min-h-0 bg-sand overflow-hidden">
    <svg viewBox="0 0 400 430" preserveAspectRatio="none" className="w-full h-full" fill="none">
      {STREETS.map((d) => <path key={d} d={d} stroke="var(--color-page)" strokeWidth="16" />)}
      <path d="M88 372H206V212H342V88" stroke="#a84800" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity={riding || arrived ? 1 : 0.35} />
    </svg>
    <Pin x={88} y={372} icon={Store} /><Pin x={342} y={88} icon={House} />
    {riding && <Pin x={arrived ? 342 : 206} y={arrived ? 134 : 212} icon={Bike} on />}
  </div>
);

export default RouteDrawing;
