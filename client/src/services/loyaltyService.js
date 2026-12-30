import apiClient from './apiClient';

/** My points, tier, rewards, invitations and history. */
export const getLoyalty = async () => (await apiClient.get('/loyalty/me')).data;

/** Use the code of the friend who invited me. */
export const joinWithCode = async (code) => (await apiClient.post('/loyalty/join', { code })).data;
