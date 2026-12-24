import React from 'react';
import {
    Navigation,
    Map as MapIcon,
    ChevronRight,
    RotateCcw,
    MapPin
} from 'lucide-react';

// Route summary over the map. Time/distance are shown only when the routing
// service actually returned them — never invented.
const NavigationPanel = ({ routeInfo, nextStop, onRecalculate, onCenter }) => {
    const hasDuration = routeInfo && Number.isFinite(parseFloat(routeInfo.duration));
    const hasDistance = routeInfo && Number.isFinite(parseFloat(routeInfo.distance));
    const hasDestination = Number.isFinite(nextStop?.lat) && Number.isFinite(nextStop?.lng);

    return (
        <div
            role="region"
            aria-label="Route summary"
            className="relative z-[2000] w-full max-w-md mx-auto mt-3 sm:absolute sm:bottom-4 sm:left-1/2 sm:-translate-x-1/2 sm:mt-0 sm:w-[calc(100%-1.5rem)]"
        >
            <div className="glass p-4 sm:p-5 rounded-[1.5rem] min-w-0 border border-white/10 shadow-2xl backdrop-blur-2xl bg-charcoal/90">
                <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3 border-b border-white/5 pb-4">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="hidden min-[420px]:flex w-12 h-12 rounded-2xl bg-gold/10 items-center justify-center border border-gold/20 shrink-0">
                                <Navigation className="w-6 h-6 text-gold" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-gold uppercase tracking-wide">Estimated travel time</p>
                                {hasDuration ? (
                                    <p className="text-xl font-bold text-soft-white">
                                        {routeInfo.duration} min
                                        {hasDistance && <span className="text-muted font-semibold text-sm"> ({routeInfo.distance} km)</span>}
                                    </p>
                                ) : (
                                    <p role="status" className="text-sm text-muted">
                                        {routeInfo ? 'Route time not available.' : 'Finding the best road route…'}
                                    </p>
                                )}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onRecalculate}
                            disabled={!onRecalculate}
                            aria-label="Recalculate route"
                            className="min-h-[48px] min-w-[48px] shrink-0 flex items-center justify-center rounded-xl bg-white/5 text-muted hover:bg-white/10 hover:text-soft-white transition-all disabled:opacity-50"
                        >
                            <RotateCcw className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="bg-white/[0.02] p-4 rounded-2xl border border-white/5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-crimson/10 flex items-center justify-center border border-crimson/20 shrink-0">
                                <MapPin className="w-5 h-5 text-crimson" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-muted uppercase tracking-wide">Next stop</p>
                                <p className="text-sm font-bold text-soft-white break-words">
                                    {nextStop?.name || 'No next stop'}
                                </p>
                                <p className="text-sm text-muted break-words">
                                    {nextStop?.address || 'Address not available'}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onCenter}
                            disabled={!onCenter}
                            aria-label="Centre map on my location"
                            className="min-h-[48px] min-w-[48px] shrink-0 rounded-xl bg-gold text-charcoal flex items-center justify-center shadow-lg shadow-gold/20 disabled:opacity-50"
                        >
                            <MapIcon className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>

                    <button
                        type="button"
                        disabled={!hasDestination}
                        onClick={() => {
                            const url = `https://www.google.com/maps/dir/?api=1&destination=${nextStop.lat},${nextStop.lng}&travelmode=driving`;
                            window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="dx-btn dx-btn-primary w-full min-h-[52px] disabled:opacity-50"
                    >
                        <Navigation className="w-5 h-5" aria-hidden="true" />
                        <span>Open Google navigation</span>
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    {!hasDestination && (
                        <p className="text-sm text-muted text-center">
                            Directions need the customer location, which is not available for this stop.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
};

export default NavigationPanel;
