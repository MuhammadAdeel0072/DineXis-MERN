// What an order says to a rider.
export const ACTIVE = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'ARRIVED'];
export const isActive = (order) => ACTIVE.includes(order.status);
export const isReady = (order) => ['READY_FOR_DELIVERY', 'DISPATCHED'].includes(order.status);
export const nameOf = (order) => `#${order.orderNumber || order._id.slice(-6).toUpperCase()}`;
export const customerOf = (order) => order.shippingAddress?.fullName || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ');
export const countOf = (order) => (order.orderItems || []).reduce((sum, item) => sum + (item.qty || 1), 0);
export const rupees = (amount) => `Rs. ${Number(amount || 0).toLocaleString('en')}`;

/** Each part once: the area is often written in the address already. */
export const addressOf = (order) => {
  const { address, landmark, area } = order.shippingAddress || {};
  return [address, landmark, area].filter((part, i, all) => part && !all.slice(0, i).some((before) => before?.toLowerCase().includes(part.toLowerCase()))).join(', ');
};
/** On a list of orders nobody has taken, the area is enough. */
export const areaOf = (order) => order.shippingAddress?.area || order.shippingAddress?.address || '';

/** Kilometres in a straight line, or nothing when a place is not known. */
export const kmOf = (order) => {
  const km = parseFloat(order.distance);
  return Number.isFinite(km) && order.shippingAddress?.lat ? km : null;
};

/** The cash the rider must still take, or 0. */
export const cashDue = (order) => (['cod', 'cash', 'cash on delivery'].includes(String(order.paymentMethod).toLowerCase()) && !order.isPaid && !order.codCollected ? order.totalPrice : 0);
export const payText = (order, t) => {
  if (cashDue(order)) return t('collect {{amount}} cash', { amount: rupees(order.totalPrice) });
  return order.codCollected ? t('cash collected') : order.isPaid ? t('already paid') : t('no cash to collect');
};

const phoneOf = (order) => order.shippingAddress?.phoneNumber || '';
export const callLink = (order) => (phoneOf(order) ? `tel:${phoneOf(order).replace(/[^0-9+]/g, '')}` : null);
/** WhatsApp wants the country code: 0300… becomes 92300…. */
export const whatsappLink = (order) => {
  const digits = phoneOf(order).replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '92');
  return digits ? `https://wa.me/${digits}` : null;
};

const maps = (destination) => `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
export const directionsTo = (order) => {
  const { lat, lng } = order.shippingAddress || {};
  if (lat && lng) return maps(`${lat},${lng}`);
  return addressOf(order) ? maps(encodeURIComponent(addressOf(order))) : null;
};
// Where the restaurant is on the map; the server counts distances from here too.
export const RESTAURANT = { lat: 33.6844, lng: 73.0479 };
export const directionsToRestaurant = (address) => maps(address ? encodeURIComponent(address) : `${RESTAURANT.lat},${RESTAURANT.lng}`);
export const directionsToAll = (orders, from) => {
  const stops = orders.map((order) => order.shippingAddress).filter((a) => a?.lat && a?.lng).map((a) => `${a.lat},${a.lng}`);
  if (!from || stops.length < 2) return null;
  const link = new URLSearchParams({ api: '1', origin: `${from.lat},${from.lng}`, destination: stops.at(-1), travelmode: 'driving', waypoints: stops.slice(0, -1).join('|') });
  return `https://www.google.com/maps/dir/?${link}`;
};

export const STATUS = {
  READY_FOR_DELIVERY: ['Ready', 'dx-badge-success'], DISPATCHED: ['Ready', 'dx-badge-success'],
  ASSIGNED: ['Assigned to you', 'dx-badge-info'], ACCEPTED: ['Accepted', 'dx-badge-info'],
  PICKED_UP: ['On the way', 'dx-badge-brand'], ARRIVED: ['At the customer', 'dx-badge-brand'],
  DELIVERY_FAILED: ['Not delivered', 'dx-badge-error'], DELIVERED: ['Delivered', 'dx-badge-success'],
};
