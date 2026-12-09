import api, { unwrapPaginated } from './api';

const guestService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/guests', { params });
    return unwrapPaginated(data, 'guests');
  },
  search: async (query, params = {}) => {
    const { data } = await api.get('/guests/search', { params: { q: query, ...params } });
    return unwrapPaginated(data, 'guests');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/guests/${id}`);
    return data?.data?.guest || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/guests', payload);
    return data?.data?.guest || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/guests/${id}`, payload);
    return data?.data?.guest || null;
  },
  getBookings: async (id, params = {}) => {
    const { data } = await api.get(`/guests/${id}/bookings`, { params });
    return unwrapPaginated(data, 'bookings');
  },
  getPayments: async (id, params = {}) => {
    const { data } = await api.get(`/guests/${id}/payments`, { params });
    return unwrapPaginated(data, 'payments');
  },
  getInvoices: async (id, params = {}) => {
    const { data } = await api.get(`/guests/${id}/invoices`, { params });
    return unwrapPaginated(data, 'invoices');
  },
  getProfile: async () => {
    const { data } = await api.get('/guests/me');
    return data?.data?.user || null;
  },
  updateProfile: async (payload) => {
    const { data } = await api.patch('/guests/me', payload);
    return data?.data?.user || null;
  },
  getMyBookings: async (params = {}) => {
    const { data } = await api.get('/guests/me/bookings', { params });
    return unwrapPaginated(data, 'bookings');
  },
  getMyPayments: async (params = {}) => {
    const { data } = await api.get('/guests/me/payments', { params });
    return unwrapPaginated(data, 'payments');
  },
  getMyInvoices: async (params = {}) => {
    const { data } = await api.get('/guests/me/invoices', { params });
    return unwrapPaginated(data, 'invoices');
  },
};

export default guestService;
