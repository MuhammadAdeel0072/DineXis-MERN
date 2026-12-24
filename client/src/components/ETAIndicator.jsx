import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';

const ETAIndicator = ({ estimatedTime }) => {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!estimatedTime) return undefined;
        const interval = setInterval(() => setNow(Date.now()), 60000);
        return () => clearInterval(interval);
    }, [estimatedTime]);

    if (!estimatedTime) return null;
    const diff = new Date(estimatedTime).getTime() - now;
    if (Number.isNaN(diff)) return null;
    const timeLeft = Math.max(0, Math.ceil(diff / 60000));

    const arrivalTime = new Date(estimatedTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return (
        <div role="status" className="bg-gold/10 border border-gold/20 rounded-[1.5rem] px-4 py-4 sm:px-8 sm:py-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
                <div className="w-11 h-11 shrink-0 bg-gold/20 rounded-xl flex items-center justify-center border border-gold/30">
                    <Clock className="w-5 h-5 text-gold" aria-hidden="true" />
                </div>
                <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-gold mb-0.5">Estimated arrival</p>
                    <p className="text-lg sm:text-2xl font-bold text-white tracking-tight dx-break">
                        {timeLeft > 0
                            ? `Arriving in about ${timeLeft} minute${timeLeft === 1 ? '' : 's'}`
                            : 'Arriving any moment now'}
                    </p>
                </div>
            </div>
            <p className="text-sm font-bold text-muted">
                Expected by <time dateTime={new Date(estimatedTime).toISOString()}>{arrivalTime}</time>
            </p>
        </div>
    );
};

export default ETAIndicator;
