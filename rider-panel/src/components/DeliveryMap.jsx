import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, MapPin, RefreshCw } from 'lucide-react';

// Custom Markers with Midnight Gourmet Aesthetics
const createCustomIcon = (color, isRider = false) => L.divIcon({
    className: 'custom-map-icon',
    html: `
        <div style="
            position: relative;
            width: ${isRider ? '40px' : '32px'};
            height: ${isRider ? '40px' : '32px'};
            background: ${color};
            border-radius: 50% 50% 50% 0;
            transform: rotate(-45deg);
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 15px rgba(0,0,0,0.4);
            border: 2px solid white;
        ">
            <div style="
                transform: rotate(45deg);
                width: 10px;
                height: 10px;
                background: white;
                border-radius: 50%;
            "></div>
        </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40]
});

const RiderIcon = createCustomIcon('#D4AF37', true);
const CustomerIcon = createCustomIcon('#E11D48', false);

// Component to auto-center the map when data changes
const MapBounds = ({ riderLoc, orders }) => {
    const map = useMap();

    useEffect(() => {
        const points = [];
        if (riderLoc) points.push([riderLoc.lat, riderLoc.lng]);
        orders.forEach(o => {
            if (o.shippingAddress?.lat && o.shippingAddress?.lng) {
                points.push([o.shippingAddress.lat, o.shippingAddress.lng]);
            }
        });

        if (points.length > 0) {
            const bounds = L.latLngBounds(points);
            const narrow = map.getSize().x < 480;
            map.fitBounds(bounds, { padding: narrow ? [28, 28] : [60, 60], maxZoom: 15 });
        }
    }, [riderLoc, orders, map]);

    return null;
};


// Leaflet caches its container size; when the phone rotates, the browser
// chrome collapses, or the layout breakpoint changes, tiles/controls end
// up misaligned until invalidateSize runs.
const MapResizer = () => {
    const map = useMap();
    useEffect(() => {
        const container = map.getContainer();
        const invalidate = () => map.invalidateSize();
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(invalidate) : null;
        observer?.observe(container);
        window.addEventListener('orientationchange', invalidate);
        const timer = setTimeout(invalidate, 250);
        return () => {
            observer?.disconnect();
            window.removeEventListener('orientationchange', invalidate);
            clearTimeout(timer);
        };
    }, [map]);
    return null;
};

const DeliveryMap = ({ riderLoc, activeOrders = [] }) => {
    const defaultCenter = [33.6844, 73.0479]; // Islamabad
    const [tilesFailed, setTilesFailed] = useState(false);
    const [tileRetry, setTileRetry] = useState(0);

    const polylinePositions = [
        riderLoc ? [riderLoc.lat, riderLoc.lng] : null,
        ...activeOrders.map(o => o.shippingAddress?.lat ? [o.shippingAddress.lat, o.shippingAddress.lng] : null)
    ].filter(Boolean);

    const destinations = activeOrders.filter((o) => o.shippingAddress?.address);

    return (
        <div className="w-full">
            <div
                role="region"
                aria-label={riderLoc
                    ? 'Map showing your location and delivery destinations. Destinations are also listed below the map.'
                    : 'Map showing delivery destinations. Your location is not available. Destinations are also listed below the map.'}
                className="w-full h-full relative"
            >
                <MapContainer
                    center={riderLoc ? [riderLoc.lat, riderLoc.lng] : defaultCenter}
                    zoom={14}
                    className="w-full h-full rounded-[1.5rem]"
                    zoomControl
                >
                    <TileLayer
                        key={tileRetry}
                        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
                        eventHandlers={{
                            tileerror: () => setTilesFailed(true),
                            tileload: () => setTilesFailed(false),
                        }}
                    />

                    {riderLoc && (
                        <Marker
                            position={[riderLoc.lat, riderLoc.lng]}
                            icon={RiderIcon}
                            title="Your current position"
                            alt="Your current position"
                            keyboard
                        >
                            <Popup className="custom-popup">
                                <div className="font-bold text-sm">Your current position</div>
                            </Popup>
                        </Marker>
                    )}

                    {activeOrders.map((order, idx) => (
                        order.shippingAddress?.lat && (
                            <Marker
                                key={order._id}
                                position={[order.shippingAddress.lat, order.shippingAddress.lng]}
                                icon={CustomerIcon}
                                title={`Stop ${idx + 1}: ${[order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Customer'}`}
                                alt={`Stop ${idx + 1} destination`}
                                keyboard
                            >
                                <Popup className="custom-popup" maxWidth={260}>
                                    <div className="p-3 bg-charcoal text-white rounded-xl w-[min(200px,65vw)] break-words">
                                        <p className="text-xs font-bold text-gold uppercase tracking-wide mb-1">Stop {idx + 1}</p>
                                        <p className="font-bold text-sm">{[order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Customer'}</p>
                                        <p className="text-sm text-muted mt-1">{[order.shippingAddress.address, order.shippingAddress.area].filter(Boolean).join(', ')}</p>
                                        <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2">
                                            <span className="text-sm font-bold text-gold">Rs. {order.totalPrice}</span>
                                            <span className="text-xs font-bold text-muted">
                                                {(order.paymentMethod || '').toLowerCase() === 'cod' ? 'Cash on delivery' : 'Prepaid'}
                                            </span>
                                        </div>
                                    </div>
                                </Popup>
                            </Marker>
                        )
                    ))}

                    {polylinePositions.length > 1 && (
                        <Polyline
                            positions={polylinePositions}
                            color="#D4AF37"
                            weight={5}
                            opacity={0.8}
                            lineCap="round"
                            lineJoin="round"
                        />
                    )}

                    <MapBounds riderLoc={riderLoc} orders={activeOrders} />
                    <MapResizer />
                </MapContainer>
            </div>

            {!riderLoc && (
                <p role="status" className="dx-hint flex items-start gap-2 mt-3">
                    <MapPin className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    Your location is not available. Allow location permission to see yourself on the map.
                </p>
            )}

            {tilesFailed && (
                <div role="alert" className="dx-alert-error text-sm mt-3">
                    <AlertTriangle className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
                    <div className="space-y-3">
                        <p>Map pictures could not load. Use the destination list below, or retry.</p>
                        <button
                            type="button"
                            className="dx-btn dx-btn-ghost"
                            onClick={() => { setTilesFailed(false); setTileRetry((n) => n + 1); }}
                        >
                            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry map
                        </button>
                    </div>
                </div>
            )}

            {destinations.length > 0 && (
                <div className="mt-4">
                    <h3 className="text-sm font-bold text-gold mb-2">Delivery destinations (text)</h3>
                    <ol className="space-y-2 text-sm text-muted">
                        {destinations.map((order, idx) => (
                            <li key={order._id} className="break-words">
                                <span className="font-bold text-soft-white">Stop {idx + 1}:</span>{' '}
                                {[order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ') || 'Customer'}
                                {': '}{[order.shippingAddress.address, order.shippingAddress.landmark, order.shippingAddress.area].filter(Boolean).join(', ')}
                            </li>
                        ))}
                    </ol>
                </div>
            )}
        </div>
    );
};

export default DeliveryMap;
