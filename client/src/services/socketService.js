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
const socket = SOCKET_URL ? io(SOCKET_URL, { autoConnect: false, auth: (cb) => cb({ token: localStorage.getItem('dinexis_token') }), }) : createNoopSocket();

export const connectSocket = (userId) => {
  if (!socket.connected) {
    socket.connect();
    socket.emit('join', userId);
  }
};

export const disconnectSocket = () => {
  if (socket.connected) {
    socket.disconnect();
  }
};

export const subscribeToOrderUpdates = (callback) => {
  socket.on('orderUpdate', callback);
};

export const unsubscribeFromOrderUpdates = () => {
  socket.off('orderUpdate');
};

export const subscribeToAdminActions = (callback) => {
  socket.on('adminAction', callback);
};

export const unsubscribeFromAdminActions = () => {
  socket.off('adminAction');
};

export default socket;
