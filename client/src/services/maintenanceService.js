import api, { unwrapPaginated } from './api';

const maintenanceService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/maintenance', { params });
    return unwrapPaginated(data, 'tickets');
  },
  getRoomHistory: async (roomId, params = {}) => {
    const { data } = await api.get(`/maintenance/rooms/${roomId}/history`, { params });
    return unwrapPaginated(data, 'tickets');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/maintenance/${id}`);
    return data?.data?.ticket || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/maintenance', payload);
    return data?.data?.ticket || null;
  },
  assign: async (id, payload) => {
    const { data } = await api.patch(`/maintenance/${id}/assign`, payload);
    return data?.data?.ticket || null;
  },
  updateStatus: async (id, payload) => {
    const { data } = await api.patch(`/maintenance/${id}/status`, payload);
    return data?.data?.ticket || null;
  },
  addNote: async (id, note) => {
    const { data } = await api.post(`/maintenance/${id}/notes`, { note });
    return data?.data?.ticket || null;
  },
  complete: async (id, payload = {}) => {
    const { data } = await api.patch(`/maintenance/${id}/complete`, payload);
    return data?.data?.ticket || null;
  },
  verify: async (id, payload = {}) => {
    const { data } = await api.patch(`/maintenance/${id}/verify`, payload);
    return data?.data?.ticket || null;
  },
  cancel: async (id, reason) => {
    const { data } = await api.patch(`/maintenance/${id}/cancel`, reason ? { reason } : {});
    return data?.data?.ticket || null;
  },
};

export default maintenanceService;
