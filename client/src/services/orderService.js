import apiClient from './apiClient';

export const createOrder = async (orderData) => {
  const response = await apiClient.post('/orders', orderData);
  return response.data;
};

export const getOrderById = async (id) => {
  const response = await apiClient.get(`/orders/${id}`);
  return response.data;
};

export const getMyOrders = async () => {
  const response = await apiClient.get('/orders/myorders');
  return response.data;
};

export const getAllOrders = async () => {
  const response = await apiClient.get('/orders');
  return response.data;
};

export const updateOrderStatus = async (id, status) => {
  const response = await apiClient.put(`/orders/${id}/status`, { status });
  return response.data;
};

export const cancelOrder = async (id, reason) => {
  const response = await apiClient.post(`/orders/${id}/cancel`, { reason });
  return response.data;
};

// After staff could not find a transfer, or to correct its reference.
export const sendPaymentReference = async (id, reference) => {
  const response = await apiClient.put(`/payments/orders/${id}/reference`, { reference });
  return response.data;
};

export const createPaymentIntent = async (amount) => {
  const response = await apiClient.post('/orders/payment-intent', { amount });
  return response.data;
};

export const getOrderReceiptUrl = (id) => {
  return `${import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5000/api' : '/api')}/orders/${id}/receipt`;
};

// Reorder feature
export const getUserOrderHistory = async () => {
  const response = await apiClient.get('/orders/user-history');
  return response.data;
};

export const reorderItems = async (orderId) => {
  const response = await apiClient.post('/orders/reorder', { orderId });
  return response.data;
};
