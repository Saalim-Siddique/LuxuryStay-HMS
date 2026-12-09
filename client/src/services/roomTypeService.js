import api, { unwrapPaginated } from './api';

const roomTypeService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/room-types', { params });
    return unwrapPaginated(data, 'roomTypes');
  },
  getPublic: async (params = {}) => {
    const { data } = await api.get('/room-types/public', { params });
    return unwrapPaginated(data, 'roomTypes');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/room-types/${id}`);
    return data?.data?.roomType || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/room-types', payload);
    return data?.data?.roomType || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/room-types/${id}`, payload);
    return data?.data?.roomType || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/room-types/${id}/activate`);
    return data?.data?.roomType || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/room-types/${id}/deactivate`);
    return data?.data?.roomType || null;
  },
};

export default roomTypeService;
