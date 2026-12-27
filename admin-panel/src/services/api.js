import axios from 'axios';
import { io } from 'socket.io-client';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5000/api' : '/api'),
});

// Add JWT Interceptor
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('dinexis_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // The owner looks at one branch or all; the server ignores it for others.
  const branch = localStorage.getItem('dinexis_branch');
  if (branch) config.headers['X-Branch'] = branch;
  return config;
});

// Socket.IO needs a long-running server. When no VITE_SOCKET_URL is
// configured (e.g. the all-on-Vercel deployment), use a no-op socket so the
// UI keeps working through the REST API instead of retrying forever.
const createNoopSocket = () => ({
  connected: false,
  on: () => {}, off: () => {}, once: () => {}, emit: () => {},
  connect: () => {}, disconnect: () => {},
});
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5000' : null);
export const socket = SOCKET_URL ? io(SOCKET_URL, { auth: (cb) => cb({ token: localStorage.getItem('dinexis_token') }), }) : createNoopSocket();


export default api;
