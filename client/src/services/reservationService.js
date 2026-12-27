import apiClient from './apiClient';

export const createReservation = async (reservationData) => {
  const response = await apiClient.post('/reservations', reservationData);
  return response.data;
};

/** Whether a time can be booked, and which others that day can. */
export const getAvailability = async (date, time, guests) => {
  const response = await apiClient.get('/reservations/availability', { params: { date, time, guests } });
  return response.data;
};

export const cancelReservation = async (id) => {
  const response = await apiClient.post(`/reservations/${id}/cancel`);
  return response.data;
};

export const getMyReservations = async () => {
  const response = await apiClient.get('/reservations/my');
  return response.data;
};
