import api, { unwrapPaginated } from './api';

const roomService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/rooms', { params });
    return unwrapPaginated(data, 'rooms');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/rooms/${id}`);
    return data?.data?.room || null;
  },
  getAvailable: async (params = {}) => {
    const { data } = await api.get('/rooms/available', { params });
    return unwrapPaginated(data, 'rooms');
  },
  create: async (payload) => {
    const { data } = await api.post('/rooms', payload);
    return data?.data?.room || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/rooms/${id}`, payload);
    return data?.data?.room || null;
  },
  assignRoomType: async (id, roomTypeId) => {
    const { data } = await api.patch(`/rooms/${id}/room-type`, { roomTypeId });
    return data?.data?.room || null;
  },
  updateStatus: async (id, status) => {
    const { data } = await api.patch(`/rooms/${id}/status`, { status });
    return data?.data?.room || null;
  },
  updateHousekeepingStatus: async (id, housekeepingStatus) => {
    const { data } = await api.patch(`/rooms/${id}/housekeeping-status`, { housekeepingStatus });
    return data?.data?.room || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/rooms/${id}/activate`);
    return data?.data?.room || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/rooms/${id}/deactivate`);
    return data?.data?.room || null;
  },
};

export default roomService;
