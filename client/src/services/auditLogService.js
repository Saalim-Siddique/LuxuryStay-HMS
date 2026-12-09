import api, { unwrapPaginated } from './api';

const auditLogService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/audit-logs', { params });
    return unwrapPaginated(data, 'auditLogs');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/audit-logs/${id}`);
    return data?.data?.auditLog || null;
  },
};

export default auditLogService;
