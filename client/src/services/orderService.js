import apiClient from './apiClient';

export const createOrder = async (orderData) => {
  const response = await apiClient.post('/orders', orderData);
  return response.data;
};

/** What the basket will cost. The server charges the same way. */
export const quoteOrder = async (basket) => {
  const response = await apiClient.post('/orders/quote', basket);
  return response.data;
};

export const getOrderById = async (id) => {
  const response = await apiClient.get(`/orders/${id}`);
  return response.data;
};

/** All my orders, or with { state, page, limit } some of them. */
export const getMyOrders = async (params) => {
  const response = await apiClient.get('/orders/myorders', { params });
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

export const sendReview = async (review) => {
  const response = await apiClient.post('/reviews', review);
  return response.data;
};

/** Saves the receipt as a PDF. */
export const downloadReceipt = async (id, orderNumber) => {
  const { data } = await apiClient.get(`/orders/${id}/receipt`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = Object.assign(document.createElement('a'), { href: url, download: `receipt-${orderNumber}.pdf` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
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
