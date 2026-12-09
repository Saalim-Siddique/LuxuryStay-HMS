import api, { unwrapPaginated } from './api';

const bookingService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/bookings', { params });
    return unwrapPaginated(data, 'bookings');
  },
  getByGuest: async (guestId, params = {}) => {
    const { data } = await api.get(`/bookings/guest/${guestId}`, { params });
    return unwrapPaginated(data, 'bookings');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/bookings/${id}`);
    return data?.data?.booking || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/bookings', payload);
    return data?.data?.booking || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/bookings/${id}`, payload);
    return data?.data?.booking || null;
  },
  confirm: async (id, payload = {}) => {
    const { data } = await api.patch(`/bookings/${id}/confirm`, payload);
    return data?.data?.booking || null;
  },
  assignRoom: async (id, roomId) => {
    const { data } = await api.patch(`/bookings/${id}/assign-room`, { roomId });
    return data?.data?.booking || null;
  },
  reprice: async (id, payload) => {
    const { data } = await api.post(`/bookings/${id}/reprice`, payload);
    return data?.data?.booking || null;
  },
  cancel: async (id, reason) => {
    const { data } = await api.patch(`/bookings/${id}/cancel`, reason ? { reason } : {});
    return data?.data?.booking || null;
  },
  markNoShow: async (id) => {
    const { data } = await api.patch(`/bookings/${id}/no-show`);
    return data?.data?.booking || null;
  },
  addCharge: async (id, payload) => {
    const { data } = await api.post(`/bookings/${id}/charges`, payload);
    return data?.data?.invoice || null;
  },
  checkOut: async (id, payload = {}) => {
    const { data } = await api.post(`/bookings/${id}/check-out`, payload);
    return data?.data || null;
  },
  checkAvailability: async (params = {}) => {
    const { data } = await api.get('/bookings/availability', { params });
    return unwrapPaginated(data, 'rooms');
  },
};

export default bookingService;
