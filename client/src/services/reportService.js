import api, { unwrapPaginated } from './api';

const reportService = {
  getOccupancy: async (params = {}) => {
    const { data } = await api.get('/reports/occupancy', { params });
    return data?.data?.report || null;
  },
  getRevenue: async (params = {}) => {
    const { data } = await api.get('/reports/revenue', { params });
    return data?.data?.report || null;
  },
  getBookings: async (params = {}) => {
    const { data } = await api.get('/reports/bookings', { params });
    return unwrapPaginated(data, 'bookings');
  },
  getPayments: async (params = {}) => {
    const { data } = await api.get('/reports/payments', { params });
    return unwrapPaginated(data, 'payments');
  },
  getRooms: async (params = {}) => {
    const { data } = await api.get('/reports/rooms', { params });
    return unwrapPaginated(data, 'rooms');
  },
  getGuests: async (params = {}) => {
    const { data } = await api.get('/reports/guests', { params });
    return unwrapPaginated(data, 'guests');
  },
  getHousekeeping: async (params = {}) => {
    const { data } = await api.get('/reports/housekeeping', { params });
    return unwrapPaginated(data, 'staffPerformance');
  },
  getMaintenance: async (params = {}) => {
    const { data } = await api.get('/reports/maintenance', { params });
    return unwrapPaginated(data, 'tickets');
  },
};

export default reportService;
