import api from './api';

const adminService = {
  getSummary: async () => {
    const { data } = await api.get('/admin/summary');
    return data?.data?.summary || null;
  },
  getHealth: async (options = {}) => {
    const { data } = await api.get('/admin/health', options);
    return data?.data?.health || null;
  },
};

export default adminService;
