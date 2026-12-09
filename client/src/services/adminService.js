import api from './api';

const adminService = {
  getSummary: async () => {
    const { data } = await api.get('/admin/summary');
    return data?.data?.summary || null;
  },
  getHealth: async () => {
    const { data } = await api.get('/admin/health');
    return data?.data?.health || null;
  },
};

export default adminService;
