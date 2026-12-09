import api, { unwrapPaginated } from './api';

const housekeepingService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/housekeeping', { params });
    return unwrapPaginated(data, 'tasks');
  },
  getMyTasks: async (params = {}) => {
    const { data } = await api.get('/housekeeping/my-tasks', { params });
    return unwrapPaginated(data, 'tasks');
  },
  getRoomHistory: async (roomId, params = {}) => {
    const { data } = await api.get(`/housekeeping/rooms/${roomId}/history`, { params });
    return unwrapPaginated(data, 'tasks');
  },
  getStaffAssignments: async (staffId, params = {}) => {
    const { data } = await api.get(`/housekeeping/staff/${staffId}/assignments`, { params });
    return unwrapPaginated(data, 'tasks');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/housekeeping/${id}`);
    return data?.data?.task || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/housekeeping', payload);
    return data?.data?.task || null;
  },
  assign: async (id, payload) => {
    const { data } = await api.patch(`/housekeeping/${id}/assign`, payload);
    return data?.data?.task || null;
  },
  updateStatus: async (id, payloadOrStatus, notes) => {
    const payload =
      typeof payloadOrStatus === 'object' && payloadOrStatus !== null
        ? payloadOrStatus
        : { status: payloadOrStatus, ...(notes !== undefined ? { notes } : {}) };
    const { data } = await api.patch(`/housekeeping/${id}/status`, payload);
    return data?.data?.task || null;
  },
  verify: async (id, payloadOrNotes) => {
    const payload =
      typeof payloadOrNotes === 'object' && payloadOrNotes !== null
        ? payloadOrNotes
        : { approved: true, ...(payloadOrNotes ? { supervisorNotes: payloadOrNotes } : {}) };
    const { data } = await api.patch(`/housekeeping/${id}/verify`, payload);
    return data?.data?.task || null;
  },
};

export default housekeepingService;
