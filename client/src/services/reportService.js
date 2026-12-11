import api, { unwrapPaginated } from './api';

const reportService = {
  getOccupancy: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/occupancy', { params, ...options });
    return data?.data?.report || null;
  },
  getRevenue: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/revenue', { params, ...options });
    return data?.data?.report || null;
  },
  getBookings: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/bookings', { params, ...options });
    return unwrapPaginated(data, 'bookings');
  },
  getPayments: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/payments', { params, ...options });
    return unwrapPaginated(data, 'payments');
  },
  getRooms: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/rooms', { params, ...options });
    return unwrapPaginated(data, 'rooms');
  },
  getGuests: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/guests', { params, ...options });
    return unwrapPaginated(data, 'guests');
  },
  getHousekeeping: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/housekeeping', { params, ...options });
    return unwrapPaginated(data, 'staffPerformance');
  },
  getMaintenance: async (params = {}, options = {}) => {
    const { data } = await api.get('/reports/maintenance', { params, ...options });
    return unwrapPaginated(data, 'tickets');
  },
};

export default reportService;
