import api from './api';
import { ROLES } from '../utils/constants';

const ROLE_DASHBOARD_PATH = {
  [ROLES.SUPER_ADMIN]: '/dashboard/super-admin',
  [ROLES.HOTEL_ADMIN]: '/dashboard/hotel-admin',
  [ROLES.STAFF]: '/dashboard/staff',
  [ROLES.GUEST]: '/dashboard/guest',
};

const dashboardService = {
  getOverview: async (params = {}) => {
    const { data } = await api.get('/dashboard', { params });
    return data?.data?.dashboard || null;
  },
  getForRole: async (role, params = {}) => {
    const endpoint = ROLE_DASHBOARD_PATH[role] || '/dashboard';
    const { data } = await api.get(endpoint, { params });
    return data?.data?.dashboard || null;
  },
};

export default dashboardService;
