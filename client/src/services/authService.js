import api, { clearAccessToken, requestSessionRefresh, setAccessToken } from './api';

/**
 * authService – Phase 1 authentication endpoints.
 * Access tokens stay in memory only; refresh tokens live in httpOnly cookies.
 */
const authService = {
  loginStaff: async (identifier, password) => {
    const trimmed = String(identifier || '').trim();
    const payload = trimmed.includes('@')
      ? { email: trimmed, password }
      : { identifier: trimmed, password };
    const { data } = await api.post('/auth/login', payload, { skipAuthRefresh: true });
    const result = data?.data || {};
    if (result.accessToken) setAccessToken(result.accessToken);
    return result;
  },

  loginGuest: async (identifier, password) => {
    const trimmed = String(identifier || '').trim();
    const payload = trimmed.includes('@')
      ? { email: trimmed, password }
      : { identifier: trimmed, password };
    const { data } = await api.post('/auth/login/guest', payload, { skipAuthRefresh: true });
    const result = data?.data || {};
    if (result.accessToken) setAccessToken(result.accessToken);
    return result;
  },

  registerGuest: async (payload) => {
    const { data } = await api.post('/auth/register/guest', payload, { skipAuthRefresh: true });
    const result = data?.data || {};
    if (result.accessToken) setAccessToken(result.accessToken);
    return result;
  },

  refreshToken: async () => requestSessionRefresh(),

  getMe: async () => {
    const { data } = await api.get('/auth/me');
    return data?.data?.user || null;
  },

  changePassword: async (currentPassword, newPassword) => {
    const { data } = await api.patch('/auth/password', { currentPassword, newPassword });
    clearAccessToken();
    return data;
  },

  logout: async () => {
    try {
      const { data } = await api.post('/auth/logout', undefined, { skipAuthRefresh: true });
      return data;
    } finally {
      clearAccessToken();
    }
  },
};

export default authService;
