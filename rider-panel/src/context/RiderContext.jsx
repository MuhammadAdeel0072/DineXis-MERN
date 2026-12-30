import { useState, useEffect, useCallback, useRef } from 'react';
import { RiderContext } from '../hooks/useRider';
import { 
    getMyOrders, 
    getRiderStats, 
    getNearbyOrders,
    claimOrder as apiClaimOrder,
    acceptOrder as apiAcceptOrder,
    pickupOrder as apiPickupOrder,
    arrivedAtDestination as apiArrivedOrder,
    confirmDelivery as apiDeliveredOrder,
    failDelivery as apiFailDelivery,
    addToRoute as apiAddToRoute,
    updateLocation as apiUpdateLocation
} from '../services/api';
import socket, { joinRiders } from '../services/socket';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import { spaced } from '../utils/spaced';
import { isActive } from '../utils/order';
import i18n from '../i18n';

// --- Optimization Helpers ---
const calculateDistance = (lat1, lon1, lat2, lon2) => {
    if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
};

const optimizeRoute = (riderLoc, orders) => {
    if (!riderLoc || orders.length === 0) return { sequence: orders, totalDist: 0 };
    
    let currentLoc = riderLoc;
    const unvisited = [...orders];
    const sequence = [];
    let totalDist = 0;

    while (unvisited.length > 0) {
        let nearestIdx = 0;
        let minDist = Infinity;

        for (let i = 0; i < unvisited.length; i++) {
            const stop = unvisited[i].shippingAddress;
            const d = calculateDistance(currentLoc.lat, currentLoc.lng, stop?.lat, stop?.lng);
            if (d < minDist) {
                minDist = d;
                nearestIdx = i;
            }
        }

        const nextStop = unvisited.splice(nearestIdx, 1)[0];
        const distToNext = calculateDistance(
            currentLoc.lat, currentLoc.lng, 
            nextStop.shippingAddress?.lat, nextStop.shippingAddress?.lng
        );
        
        totalDist += distToNext;
        sequence.push({ ...nextStop, routeDistance: distToNext.toFixed(2) });
        currentLoc = { 
            lat: nextStop.shippingAddress?.lat, 
            lng: nextStop.shippingAddress?.lng 
        };
    }

    return { sequence, totalDist: totalDist.toFixed(2) };
};

// --- GPS Error Handler ---
const getGeoErrorMessage = (error) => {
    switch (error.code) {
        case 1: return i18n.t('Your location is blocked. Allow it in the phone settings to see routes.');
        case 2: return i18n.t('Your location cannot be found at the moment.');
        case 3: return i18n.t('Your location cannot be found at the moment.');
        default: return i18n.t('Your location cannot be found at the moment.');
    }
};

// --- Geolocation Options ---
const GEO_OPTIONS_ONESHOT = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 30000
};

const GEO_OPTIONS_WATCH = {
    enableHighAccuracy: true,
    timeout: 20000,
    maximumAge: 10000
};

// Kept on this phone. Offline hides the ready orders and stops sending the
// location, unless a delivery is under way.
const ONLINE_KEY = 'dinexis-rider-online';
const readOnline = () => { try { return localStorage.getItem(ONLINE_KEY) !== 'no'; } catch { return true; } };

export const RiderProvider = ({ children }) => {
    const { user } = useAuth();
    const [nearbyOrders, setNearbyOrders] = useState([]);
    const [myOrders, setMyOrders] = useState([]);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null); // { offline, message }
    const [loadedAt, setLoadedAt] = useState(null); // when the shown orders came
    const [online, setOnlineNow] = useState(readOnline);
    const [location, setLocation] = useState(null);
    const [routeInfo, setRouteInfo] = useState({ sequence: [], totalDistance: 0 });
    
    const refreshTimer = useRef(null);
    const myOrdersRef = useRef([]);
    const watchIdRef = useRef(null);          
    const gpsErrorShownRef = useRef(false);   
    const locationRef = useRef(null);         
    const latestRef = useRef(0); // number of the newest request or change

    useEffect(() => {
        myOrdersRef.current = myOrders;
    }, [myOrders]);

    useEffect(() => {
        locationRef.current = location;
    }, [location]);

    const getCurrentPositionSafe = useCallback(() => {
        return new Promise((resolve) => {
            if (!navigator.geolocation) return resolve(null);
            navigator.geolocation.getCurrentPosition(
                (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                () => resolve(null),
                GEO_OPTIONS_ONESHOT
            );
        });
    }, []);

    const fetchData = useCallback(async () => {
        if (!user) return;
        const request = ++latestRef.current;
        try {
            // Orders do not wait long for the GPS; the last position will do.
            const locate = online || myOrdersRef.current.some(isActive);
            const locObj = !locate ? null : await Promise.race([
                getCurrentPositionSafe(),
                new Promise((resolve) => { setTimeout(() => resolve(locationRef.current), 1500); }),
            ]);
            if (request !== latestRef.current) return;
            if (locObj) setLocation(locObj);

            const [mine, nearby, currentStats] = await Promise.all([
                getMyOrders(locObj?.lat, locObj?.lng),
                online ? getNearbyOrders(locObj?.lat, locObj?.lng) : [],
                getRiderStats()
            ]);

            if (request !== latestRef.current) return; // something newer happened
            setError(null);
            setLoadedAt(Date.now());
            setStats(currentStats);
            setNearbyOrders(nearby);

            // A failed delivery goes back to the restaurant: not a stop on the route.
            const isStop = (o) => !['DELIVERED', 'DELIVERY_FAILED'].includes(o.status);
            const active = mine.filter(isStop);
            const history = mine.filter(o => !isStop(o));
            
            if (locObj && active.length > 0) {
                const optimized = optimizeRoute(locObj, active);
                setMyOrders([...optimized.sequence, ...history]);
                setRouteInfo({ sequence: optimized.sequence, totalDistance: optimized.totalDist });
            } else {
                setMyOrders(mine);
                setRouteInfo({ sequence: [], totalDistance: 0 });
            }
        } catch (error) {
            if (request !== latestRef.current) return;
            setError({ offline: !error.response, message: error.response?.data?.message });
        } finally {
            if (request === latestRef.current) setLoading(false);
        }
    }, [user, online, getCurrentPositionSafe]);

    const startLocationWatcher = useCallback(() => {
        if (!navigator.geolocation || watchIdRef.current !== null) return;

        watchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                const { latitude: lat, longitude: lng } = pos.coords;
                setLocation({ lat, lng });
                gpsErrorShownRef.current = false;

                const activeOrder = myOrdersRef.current.find(o => ['ACCEPTED', 'PICKED_UP', 'ARRIVED'].includes(o.status));
                
                socket.emit('updateRiderLocation', {
                    riderId: user?._id,
                    lat, lng,
                    orderId: activeOrder?._id,
                    status: activeOrder?.status || 'IDLE'
                });

                if (activeOrder) {
                    apiUpdateLocation(activeOrder._id, lat, lng).catch(() => {});
                }
            },
            (err) => {
                if (gpsErrorShownRef.current) return;
                if (err.code === 3) return; // Ignore timeout spam

                gpsErrorShownRef.current = true;
                const msg = getGeoErrorMessage(err);
                toast.error(msg, { id: 'gps-error', duration: 4000 });
            },
            GEO_OPTIONS_WATCH
        );
    }, [user]);

    const stopLocationWatcher = useCallback(() => {
        if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
        }
    }, []);

    useEffect(() => {
        if (!user) return;

        fetchData();
        joinRiders();

        const handleRefresh = spaced(() => fetchData());

        const handleReady = () => {
            fetchData();
            if (online) toast.success(i18n.t('A new order is ready'), { id: 'new-order' });
        };
        socket.on('order:ready', handleReady);
        socket.on('orderDispatchReady', handleReady);

        // Only when someone else gave it to me, not when I took it myself.
        socket.on('riderAssigned', (order) => {
            const mine = String(order?.rider?._id || order?.rider) === String(user._id);
            const last = order?.statusHistory?.[order.statusHistory.length - 1];
            if (mine && last?.role !== 'rider') toast.success(i18n.t('Order {{order}} was given to you', { order: `#${order.orderNumber}` }), { id: `assigned-${order._id}` });
        });
        socket.on('orderUpdate', handleRefresh);
        socket.on('reconnect', () => {
            joinRiders();
            fetchData();
        });

        window.addEventListener('online', fetchData); // the phone has a connection again
        refreshTimer.current = setInterval(fetchData, 45000);

        return () => {
            handleRefresh.stop();
            socket.off('order:ready');
            socket.off('orderDispatchReady');
            socket.off('riderAssigned');
            socket.off('orderUpdate');
            socket.off('reconnect');
            window.removeEventListener('online', fetchData);
            if (refreshTimer.current) clearInterval(refreshTimer.current);
        };
    }, [user, online, fetchData]);

    const tracking = Boolean(user) && (online || myOrders.some(isActive));
    useEffect(() => {
        if (!tracking) return undefined;
        startLocationWatcher();
        return stopLocationWatcher;
    }, [tracking, startLocationWatcher, stopLocationWatcher]);

    const setOnline = (on) => {
        try { localStorage.setItem(ONLINE_KEY, on ? 'yes' : 'no'); } catch { /* private mode */ }
        setOnlineNow(on);
    };

    const updateLocalOrderStatus = (orderId, newStatus) => {
        setMyOrders(prev => prev.map(o => o._id === orderId ? { ...o, status: newStatus } : o));
    };

    // Show the step at once, and drop answers that were asked for before it.
    // Afterwards load what the server has, whether the step worked or not.
    const step = async (id, shown, send) => {
        latestRef.current += 1;
        const before = myOrdersRef.current.find((o) => o._id === id);
        if (shown) updateLocalOrderStatus(id, shown);
        try {
            return await send();
        } catch (error) {
            // Without a connection nothing else would take the step back.
            if (shown && before) setMyOrders((prev) => prev.map((o) => (o._id === id ? before : o)));
            throw error;
        } finally {
            fetchData();
        }
    };
    const claim = (id) => step(id, null, () => apiClaimOrder(id));
    const accept = (id) => step(id, 'ACCEPTED', () => apiAcceptOrder(id));
    const pickup = (id) => step(id, 'PICKED_UP', () => apiPickupOrder(id));
    const arrive = (id) => step(id, 'ARRIVED', () => apiArrivedOrder(id));
    const deliver = (id, cashCollected = false) => step(id, 'DELIVERED', () => apiDeliveredOrder(id, { cashCollected }));
    const fail = (id, body) => step(id, null, () => apiFailDelivery(id, body));
    const batchToRoute = (id) => step(id, null, () => apiAddToRoute(id, locationRef.current));

    const value = {
        availableOrders: online ? nearbyOrders : [],
        myOrders,
        stats,
        loading,
        error,
        loadedAt,
        online,
        setOnline,
        location,
        routeInfo,
        refreshData: fetchData,
        claim, accept, pickup, arrive, deliver, fail, batchToRoute
    };

    return (
        <RiderContext.Provider value={value}>
            {children}
        </RiderContext.Provider>
    );
};
