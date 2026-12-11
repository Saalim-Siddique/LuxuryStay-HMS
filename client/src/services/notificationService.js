import api, { unwrapPaginated } from './api';

const notificationService = {
  getMyNotifications: async (params = {}, options = {}) => {
    const { data } = await api.get('/notifications', { params, ...options });
    const unwrapped = unwrapPaginated(data, 'notifications');
    return {
      ...unwrapped,
      unreadCount: data?.data?.unreadCount ?? 0,
    };
  },
  getUnreadCount: async (params = {}, options = {}) => {
    const { data } = await api.get('/notifications/unread-count', { params, ...options });
    return data?.data?.unreadCount ?? 0;
  },
  getOne: async (id) => {
    const { data } = await api.get(`/notifications/${id}`);
    return data?.data?.notification || null;
  },
  markRead: async (id) => {
    const { data } = await api.patch(`/notifications/${id}/read`);
    return data?.data?.notification || null;
  },
  markAllRead: async (params = {}) => {
    const { data } = await api.patch('/notifications/read-all', undefined, { params });
    return data?.data || null;
  },
  send: async (payload) => {
    const { data } = await api.post('/notifications', payload);
    return data?.data?.notification || null;
  },
};

export default notificationService;
