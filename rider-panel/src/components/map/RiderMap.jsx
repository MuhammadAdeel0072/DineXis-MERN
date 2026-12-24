import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, MapPin, RefreshCw } from 'lucide-react';
import { fetchRoadRoute } from '../../services/RoutingService';
import NavigationPanel from '../NavigationPanel';
import RiderMarker from './RiderMarker';
import StopMarkers from './StopMarkers';
import RouteLayer from './RouteLayer';
import './RiderMap.css';

const RESTAURANT_LOC = { lat: 33.6844, lng: 73.0479 };

const MapController = ({ riderLoc, centerTrigger }) => {
    const map = useMap();
    const firstLoad = useRef(true);

    useEffect(() => {
        if (firstLoad.current && riderLoc) {
            map.setView([riderLoc.lat, riderLoc.lng], 16);
            firstLoad.current = false;
        }
    }, [riderLoc, map]);

    useEffect(() => {
        if (centerTrigger > 0 && riderLoc) {
            map.panTo([riderLoc.lat, riderLoc.lng], { animate: true });
        }
    }, [centerTrigger, riderLoc, map]);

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

const RiderMap = ({ order, riderLoc, allOrders = [] }) => {
    const [route, setRoute] = useState(null);
    const [routeFailed, setRouteFailed] = useState(false);
    const [tilesFailed, setTilesFailed] = useState(false);
    const [tileRetry, setTileRetry] = useState(0);
    const [centerTrigger, setCenterTrigger] = useState(0);
    const lastRecalcLoc = useRef(null);

    // The order being viewed may not be in myOrders yet (e.g. ready queue);
    // include it so its destination is not missing from the map.
    const activeOrders = useMemo(() => {
        const active = allOrders.filter((o) => ['ACCEPTED', 'PICKED_UP', 'ARRIVED'].includes(o.status));
        if (order && !active.some((o) => o._id === order._id) &&
            ['READY_FOR_DELIVERY', 'DISPATCHED', 'ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'].includes(order.status)) {
            return [order, ...active];
        }
        return active;
    }, [allOrders, order]);

    const getRoutePoints = useCallback(() => {
        if (!riderLoc) return [];
        const points = [{ lat: riderLoc.lat, lng: riderLoc.lng }];
        const needsPickup = activeOrders.some((o) => o.status === 'ACCEPTED');
        if (needsPickup) points.push(RESTAURANT_LOC);
        activeOrders.forEach((o) => {
            if (o.shippingAddress?.lat && o.shippingAddress?.lng) {
                points.push({ lat: o.shippingAddress.lat, lng: o.shippingAddress.lng });
            }
        });
        return points;
    }, [riderLoc, activeOrders]);

    const updateRoute = useCallback(async () => {
        const points = getRoutePoints();
        if (points.length < 2) {
            setRoute(null);
            setRouteFailed(false);
            return;
        }
        const roadData = await fetchRoadRoute(points);
        if (roadData) {
            setRoute(roadData);
            setRouteFailed(false);
            lastRecalcLoc.current = riderLoc;
        } else {
            setRouteFailed(true);
        }
    }, [getRoutePoints, riderLoc]);

    useEffect(() => {
        updateRoute();
    }, [updateRoute]);

    useEffect(() => {
        if (!riderLoc || !lastRecalcLoc.current) return;
        const distMoved = Math.sqrt(
            Math.pow(riderLoc.lat - lastRecalcLoc.current.lat, 2) +
            Math.pow(riderLoc.lng - lastRecalcLoc.current.lng, 2)
        );
        if (distMoved > 0.002) updateRoute();
    }, [riderLoc, updateRoute]);

    const nextStopOrder = activeOrders[0] || order;
    const nextStop = nextStopOrder?.status === 'ACCEPTED'
        ? { name: 'Restaurant (pickup)', address: 'DineXis kitchen', lat: RESTAURANT_LOC.lat, lng: RESTAURANT_LOC.lng }
        : {
            name: [nextStopOrder?.user?.firstName, nextStopOrder?.user?.lastName].filter(Boolean).join(' ') || 'Customer',
            address: nextStopOrder?.shippingAddress?.address,
            lat: nextStopOrder?.shippingAddress?.lat,
            lng: nextStopOrder?.shippingAddress?.lng,
        };

    return (
        <div className="w-full">
            <div
                role="region"
                aria-label={riderLoc
                    ? `Delivery map. Next stop: ${nextStop.name}${nextStop.address ? `, ${nextStop.address}` : ''}.`
                    : `Delivery map. Your location is not available. Next stop: ${nextStop.name}${nextStop.address ? `, ${nextStop.address}` : ''}.`}
                className="relative w-full"
            >
                <div className="relative w-full h-[340px] sm:h-[500px] md:h-[600px] rounded-[1.5rem] overflow-hidden shadow-2xl border border-white/5 bg-charcoal">
                <MapContainer
                    center={riderLoc ? [riderLoc.lat, riderLoc.lng] : [RESTAURANT_LOC.lat, RESTAURANT_LOC.lng]}
                    zoom={16}
                    className="w-full h-full"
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
                    <RouteLayer coordinates={route?.coordinates} />
                    <StopMarkers restaurantLoc={RESTAURANT_LOC} activeOrders={activeOrders} />
                    <RiderMarker position={riderLoc} />
                    <MapController riderLoc={riderLoc} centerTrigger={centerTrigger} />
                    <MapResizer />
                </MapContainer>
                </div>

                <NavigationPanel
                    routeInfo={route}
                    nextStop={nextStop}
                    onRecalculate={updateRoute}
                    onCenter={() => setCenterTrigger((prev) => prev + 1)}
                />
            </div>

            {!riderLoc && (
                <p role="status" className="dx-hint flex items-start gap-2 mt-3">
                    <MapPin className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    Your location is not available. Allow location permission, or use Open directions with the address above.
                </p>
            )}
            {routeFailed && (
                <p role="status" className="dx-hint flex items-start gap-2 mt-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    Road route could not be loaded. Use Open Google navigation in the panel above.
                </p>
            )}
            {tilesFailed && (
                <div role="alert" className="dx-alert-error text-sm mt-3">
                    <AlertTriangle className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
                    <div className="space-y-3">
                        <p>Map pictures could not load. The address above still works with Open directions.</p>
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
        </div>
    );
};

export default RiderMap;
