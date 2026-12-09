import api, { unwrapPaginated } from './api';

const invoiceService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/invoices', { params });
    return unwrapPaginated(data, 'invoices');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/invoices/${id}`);
    return data?.data?.invoice || null;
  },
  getPrintable: async (id) => {
    const { data } = await api.get(`/invoices/${id}/print`);
    return data?.data || null;
  },
  getByBooking: async (bookingId) => {
    const { data } = await api.get(`/invoices/booking/${bookingId}`);
    return data?.data?.invoice || null;
  },
  getByGuest: async (guestId, params = {}) => {
    const { data } = await api.get(`/invoices/guest/${guestId}`, { params });
    return unwrapPaginated(data, 'invoices');
  },
  generate: async (payload) => {
    const { data } = await api.post('/invoices', payload);
    return data?.data?.invoice || null;
  },
  addServiceCharge: async (id, payload) => {
    const { data } = await api.post(`/invoices/${id}/charges`, payload);
    return data?.data?.invoice || null;
  },
  applyDiscount: async (id, payload) => {
    const { data } = await api.patch(`/invoices/${id}/discount`, payload);
    return data?.data?.invoice || null;
  },
  issue: async (id) => {
    const { data } = await api.patch(`/invoices/${id}/issue`);
    return data?.data?.invoice || null;
  },
  void: async (id, reason) => {
    const { data } = await api.patch(`/invoices/${id}/void`, { reason });
    return data?.data?.invoice || null;
  },
};

export default invoiceService;
