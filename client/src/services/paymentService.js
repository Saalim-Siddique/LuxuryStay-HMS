import api, { unwrapPaginated } from './api';

const paymentService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/payments', { params });
    return unwrapPaginated(data, 'payments');
  },
  getByBooking: async (bookingId, params = {}) => {
    const { data } = await api.get(`/payments/booking/${bookingId}`, { params });
    return unwrapPaginated(data, 'payments');
  },
  getByInvoice: async (invoiceId, params = {}) => {
    const { data } = await api.get(`/payments/invoice/${invoiceId}`, { params });
    return unwrapPaginated(data, 'payments');
  },
  getByGuest: async (guestId, params = {}) => {
    const { data } = await api.get(`/payments/guest/${guestId}`, { params });
    return unwrapPaginated(data, 'payments');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/payments/${id}`);
    return data?.data?.payment || null;
  },
  getPrintable: async (id) => {
    const { data } = await api.get(`/payments/${id}/print`);
    return data?.data || null;
  },
  record: async (payload) => {
    const { data } = await api.post('/payments', payload);
    return data?.data?.payment || null;
  },
  refund: async (id, payload) => {
    const { data } = await api.post(`/payments/${id}/refund`, payload);
    return data?.data?.payment || null;
  },
};

export default paymentService;
