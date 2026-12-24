import { io } from 'socket.io-client';

// Socket.IO needs a long-running server. When no VITE_SOCKET_URL is
// configured (e.g. the all-on-Vercel deployment), use a no-op socket so the
// UI keeps working through the REST API instead of retrying forever.
const createNoopSocket = () => ({
  connected: false,
  on: () => {}, off: () => {}, once: () => {}, emit: () => {},
  connect: () => {}, disconnect: () => {},
});
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://localhost:5000' : null);
const socket = SOCKET_URL ? io(SOCKET_URL, {
  withCredentials: true,
  auth: (cb) => cb({ token: localStorage.getItem('dinexis_token') }),
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
  autoConnect: true
}) : createNoopSocket();

export const joinKitchen = () => {
  if (socket.connected) {
    socket.emit('joinKitchen');
    console.log('Kitchen Sync: JOIN signal emitted');
  } else {
    socket.once('connect', () => {
      socket.emit('joinKitchen');
      console.log('Kitchen Sync: JOIN signal emitted after connect');
    });
  }
};

export default socket;
