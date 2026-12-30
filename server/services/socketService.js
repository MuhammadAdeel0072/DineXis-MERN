// server/services/socketService.js
const socketIO = require('socket.io');
const User = require('../models/User');
const { resolveAccess } = require('./accountAccess');
const { readToken, isTokenCurrent } = require('./session');
const { isMissing } = require('./twoStep');
const { can } = require('./permissions');

let io;

// Events that carry only public catalogue data (or a bare { type } ping)
// and may go to every connected socket, including guests. Every other
// emitEvent(null, ...) payload contains order/reservation details, so it
// is routed to staff rooms only instead of broadcast to all clients.
const PUBLIC_EVENTS = new Set([
  'dealCreated', 'dealUpdated', 'dealDeleted', 'productUpdated', 'adminAction',
]);
const FULL_ROOMS = ['admin', 'counter']; // the kitchen and riders get less

// The kitchen cooks: it does not need phone numbers, addresses or references.
const forKitchen = (data) => {
  if (!data?.shippingAddress) return data;
  const { shippingAddress, paymentReference, ...order } = typeof data.toObject === 'function' ? data.toObject() : data;
  return { ...order, shippingAddress: { fullName: shippingAddress.fullName } };
};

// Every rider hears every event, so it says which order changed and whose it
// is. The rider app then loads its own orders, with their addresses.
const forRiders = (data) => {
  if (!data || typeof data !== 'object') return undefined;
  const { _id, orderNumber, status, rider, statusHistory } = typeof data.toObject === 'function' ? data.toObject() : data;
  return { _id, orderNumber, status, rider: rider?._id || rider, statusHistory: statusHistory?.map((h) => ({ status: h.status, role: h.role })) };
};

// Staff also join a room for their branch. What belongs to one branch is not
// sent to the others; an owner is in none of these rooms and hears it all.
const placeOf = (branch) => `at:${branch || 'main'}`;
const elsewhere = (data) => {
  if (!data?.orderNumber && !data?.reservationDate) return [];
  return [...io.sockets.adapter.rooms.keys()].filter((room) => room.startsWith('at:') && room !== placeOf(data.branch));
};

// Authenticate the handshake with the same JWT the frontends send to the
// REST API. Clients should connect with:
//   io(SOCKET_URL, { auth: (cb) => cb({ token: localStorage.getItem('dinexis_token') }) })
// (auth callback so reconnects pick up the current token; panels that
// create the socket before login must disconnect/connect after login).
// A token may also arrive as ?token= or an Authorization: Bearer header.
// No token = guest: public catalogue events only, no room joins.
// An invalid/expired token is rejected so the client knows to re-login
// instead of silently losing realtime updates.
const authenticateSocket = async (socket, next) => {
  const handshake = socket.handshake || {};
  const authHeader = handshake.headers && handshake.headers.authorization;
  const token = (handshake.auth && handshake.auth.token)
    || (handshake.query && handshake.query.token)
    || (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.split(' ')[1] : null);

  if (!token || typeof token !== 'string') {
    socket.data.user = null;
    return next();
  }
  try {
    const decoded = readToken(token);
    const user = await User.findById(decoded.id).select('email role isActive isOnboarded tokenVersion permissionChanges twoStepOn').lean();
    const access = await resolveAccess(user);
    if (!access.allowed || !isTokenCurrent(decoded, user) || isMissing(user)) {
      return next(new Error('Not authorized'));
    }
    // On leave: personal events only, no staff rooms or staff actions.
    socket.data.user = {
      id: user._id.toString(), role: access.onLeave ? null : user.role, seesOrders: can(user, 'orders.view'), at: access.branch === undefined ? null : placeOf(access.branch),
    };
    return next();
  } catch (error) {
    return next(new Error('Not authorized, token failed'));
  }
};

const init = (server) => {
  io = socketIO(server, {
    cors: {
      // Wildcard + credentials is invalid; no cookie auth is used here.
      origin: (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean).length
        ? (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean)
        : '*',
      methods: ['GET', 'POST'],
      credentials: Boolean((process.env.CORS_ORIGINS || '').trim()),
    },
  });

  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const role = user && user.role;
    console.log(`Socket Connected: ${socket.id}${user ? ` (user ${user.id}, role ${role})` : ' (guest)'}`);

    if (user) {
      // Personal room + role rooms are joined server-side from the verified
      // token, so realtime works even if a client forgets its join emit.
      socket.join(user.id);
      if (role === 'admin') { socket.join('admin'); socket.join('kitchen'); }
      // Managers and cashiers get order updates, not staff or salary ones.
      if (['manager', 'cashier', 'waiter'].includes(role) && user.seesOrders) socket.join('counter');
      if (role && user.at) socket.join(user.at);
      if (role === 'chef') socket.join('kitchen');
      if (role === 'rider') socket.join('rider');
    }

    // Personal room: only your own (admins may join any for support).
    socket.on('join', (userId) => {
      if (user && typeof userId === 'string' && (userId === user.id || role === 'admin')) {
        socket.join(userId);
      }
    });

    socket.on('joinKitchen', () => {
      if (role === 'chef' || role === 'admin') socket.join('kitchen');
    });

    socket.on('joinAdmin', () => {
      if (role === 'admin') socket.join('admin');
    });

    socket.on('joinRider', () => {
      if (role === 'rider' || role === 'admin') socket.join('rider');
    });

    // Live rider location: riders (and admins) only, identity comes from
    // the token, and it goes to the admin room — not to every client.
    socket.on('updateRiderLocation', (data) => {
      if (!user || (role !== 'rider' && role !== 'admin')) return;
      const lat = Number(data && data.lat);
      const lng = Number(data && data.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)
          || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
      io.to('admin').emit('riderLocationSynced', {
        riderId: user.id,
        lat,
        lng,
        orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
        status: typeof data.status === 'string' ? data.status.slice(0, 50) : undefined,
      });
    });

    // Site-wide refresh pings: admin sockets only, sanitized to { type }
    // so a client cannot broadcast arbitrary content to everyone.
    socket.on('adminAction', (data) => {
      if (role !== 'admin') return;
      if (!data || typeof data.type !== 'string' || !data.type.trim()) return;
      io.emit('adminAction', { type: data.type.trim().slice(0, 50) });
    });

    socket.on('disconnect', () => {
      console.log('Socket Disconnected:', socket.id);
    });
  });

  return io;
};

const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized!');
  }
  return io;
};

/**
 * Emit event to a specific room, or (room = null) to all sockets for
 * public catalogue events and to staff rooms for everything else, since
 * those payloads contain customer order/reservation details.
 */
const emitEvent = (room, event, data) => {
  if (!io) return;
  try {
    if (room) {
      const staffRoom = [...FULL_ROOMS, 'kitchen', 'rider'].includes(room);
      io.to(room).except(staffRoom ? elsewhere(data) : []).emit(event, room === 'kitchen' ? forKitchen(data) : data);
    } else if (PUBLIC_EVENTS.has(event)) {
      io.emit(event, data);
    } else {
      const others = elsewhere(data);
      io.to(FULL_ROOMS).except(others).emit(event, data);
      io.to('kitchen').except([...FULL_ROOMS, ...others]).emit(event, forKitchen(data));
      io.to('rider').except([...FULL_ROOMS, 'kitchen', ...others]).emit(event, forRiders(data));
    }
  } catch (error) {
    // Events are sent after a change is saved. A failed one must not make the
    // change look failed; screens also refresh by themselves.
    console.error(`Live update "${event}" failed:`, error.message);
  }
};

/**
 * Drop a user's live connections after their access changes. Every signed-in
 * socket joins a room named after its user id.
 */
const disconnectUser = (userId) => {
  if (io) io.in(userId.toString()).disconnectSockets(true);
};

module.exports = { init, getIO, emitEvent, disconnectUser };
