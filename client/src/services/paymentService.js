import apiClient from './apiClient';

export const getPaymentConfig = async () => {
  const response = await apiClient.get('/payments/config');
  return response.data;
};

/** The payment page of an order that is paid online: { url } or { paid }. */
export const startOnlinePayment = async (orderId) => (await apiClient.post(`/online/orders/${orderId}`)).data;

/** Whether my order was paid: { state }. */
export const getOnlinePayment = async (orderId) => (await apiClient.get(`/online/orders/${orderId}`)).data;
