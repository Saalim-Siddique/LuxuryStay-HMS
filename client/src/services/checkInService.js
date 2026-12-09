import api, { unwrapPaginated } from './api';

const checkInService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/check-ins', { params });
    return unwrapPaginated(data, 'checkIns');
  },
  getCheckOuts: async (params = {}) => {
    const { data } = await api.get('/check-ins/check-outs', { params });
    return unwrapPaginated(data, 'checkIns');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/check-ins/${id}`);
    return data?.data?.checkIn || null;
  },
  checkIn: async (payload) => {
    const { data } = await api.post('/check-ins', payload);
    return data?.data?.checkIn || null;
  },
  walkIn: async (payload) => {
    const { data } = await api.post('/check-ins/walk-in', payload);
    return data?.data || null;
  },
  checkOut: async (checkInId, payload = {}) => {
    const { data } = await api.post(`/check-ins/${checkInId}/check-out`, payload);
    return data?.data || null;
  },
  checkOutByBooking: async (bookingId, payload = {}) => {
    const { data } = await api.post(`/check-ins/booking/${bookingId}/check-out`, payload);
    return data?.data || null;
  },
};

export default checkInService;
