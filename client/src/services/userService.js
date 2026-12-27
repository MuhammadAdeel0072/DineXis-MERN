import apiClient from './apiClient';

export const getUserProfile = async () => {
  const response = await apiClient.get('/auth/profile');
  return response.data;
};

// Authentication service using custom JWT identity system


export const updateUserProfile = async (userData) => {
  const response = await apiClient.put('/auth/profile', userData);
  return response.data;
};

const addresses = (request) => request.then(({ data }) => data.addresses);
export const addAddress = (address) => addresses(apiClient.post('/auth/addresses', address));
export const changeAddress = (id, changes) => addresses(apiClient.put(`/auth/addresses/${id}`, changes));
export const removeAddress = (id) => addresses(apiClient.delete(`/auth/addresses/${id}`));

export const addFavorite = async (productId) => {
  const response = await apiClient.post(`/users/favorites/${productId}`);
  return response.data;
};

export const removeFavorite = async (productId) => {
  const response = await apiClient.delete(`/users/favorites/${productId}`);
  return response.data;
};
