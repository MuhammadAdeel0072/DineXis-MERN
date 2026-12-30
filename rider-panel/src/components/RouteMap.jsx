import { useEffect, useState } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Notice } from './ui';
import { RESTAURANT, addressOf } from '../utils/order';
import { useDark } from '../hooks/useDark';

const pin = (html, className = '') => L.divIcon({ className: '', html: `<div class="map-pin ${className}">${html}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] });
const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const RIDER = pin(svg('<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.500" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>'), 'map-pin-rider');
const KITCHEN = pin(svg('<path d="M4 10v10h16V10M3 10l2-6h14l2 6ZM9 20v-6h6v6"/>'));
const HOME = pin(svg('<path d="m3 11 9-8 9 8v10H3ZM9 21v-8h6v8"/>'));

/** Shows every place at once, and again when the places change or it is asked for. */
const Fit = ({ places, trigger }) => {
  const map = useMap();
  useEffect(() => {
    const points = JSON.parse(places);
    if (points.length) map.fitBounds(points, { padding: [44, 44], maxZoom: 16 });
  }, [map, places, trigger]);
  // Leaflet remembers its size; tell it when the phone turns.
  useEffect(() => {
    const watch = new ResizeObserver(() => map.invalidateSize());
    watch.observe(map.getContainer());
    return () => watch.disconnect();
  }, [map]);
  return null;
};

const RouteMap = ({ stops = [], restaurant = false, riderLoc, route, className = 'h-72', children }) => {
  const { t } = useTranslation();
  const dark = useDark();
  const [fit, setFit] = useState(0);
  const [tiles, setTiles] = useState({ failed: false, retry: 0 });
  const homes = stops.filter((order) => order.shippingAddress?.lat && order.shippingAddress?.lng);
  const at = ({ lat, lng }) => [lat, lng];
  const near = riderLoc && at({ lat: Number(riderLoc.lat.toFixed(2)), lng: Number(riderLoc.lng.toFixed(2)) }); // do not jump at every step of the rider
  const places = [near, restaurant && at(RESTAURANT), ...homes.map((order) => at(order.shippingAddress))].filter(Boolean);
  return (
    <div className="space-y-3">
      <div role="region" aria-label={t('Map of the route. The address is also written on this page.')} dir="ltr" className={`relative isolate overflow-hidden rounded-3xl border border-line ${className}`}>
        <MapContainer center={places[0] || at(RESTAURANT)} zoom={14} className="w-full h-full">
          <TileLayer
            key={tiles.retry}
            url={`https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'rastertiles/voyager'}/{z}/{x}/{y}{r}.png`}
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            eventHandlers={{ tileerror: () => setTiles((now) => ({ ...now, failed: true })), tileload: () => setTiles((now) => (now.failed ? { ...now, failed: false } : now)) }}
          />
          {route?.coordinates && <Polyline positions={route.coordinates} pathOptions={{ color: dark ? '#ffb45f' : '#a84800', weight: 6, lineCap: 'round', lineJoin: 'round' }} />}
          {restaurant && <Marker position={at(RESTAURANT)} icon={KITCHEN} title={t('The restaurant')} alt={t('The restaurant')} />}
          {homes.map((order, i) => <Marker key={order._id} position={at(order.shippingAddress)} icon={homes.length > 1 ? pin(i + 1) : HOME} title={addressOf(order)} alt={`${t('Stop {{n}}', { n: i + 1 })}: ${addressOf(order)}`} />)}
          {riderLoc && <Marker position={at(riderLoc)} icon={RIDER} zIndexOffset={1000} title={t('You are here')} alt={t('You are here')} />}
          <Fit places={JSON.stringify(places)} trigger={fit} />
        </MapContainer>
        {children}
        <button type="button" onClick={() => setFit(fit + 1)} aria-label={t('Show the whole route')} className="dx-round !absolute !w-12 !h-12 bottom-8 right-3 z-[1000]"><LocateFixed className="w-5 h-5" aria-hidden="true" /></button>
      </div>
      {tiles.failed && <Notice kind="warning" title={t('The map pictures could not be loaded')} action={<button type="button" onClick={() => setTiles((now) => ({ failed: false, retry: now.retry + 1 }))} className="dx-btn-ghost dx-small">{t('Try again')}</button>}>{t('Open directions still works.')}</Notice>}
      {!riderLoc && <p className="dx-hint !mt-0">{t('Your own position is not known. Allow location on this phone to see the way.')}</p>}
    </div>
  );
};

export default RouteMap;
