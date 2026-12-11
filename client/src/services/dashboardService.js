import api from './api';
import { ROLES } from '../utils/constants';

const ROLE_DASHBOARD_PATH = {
  [ROLES.SUPER_ADMIN]: '/dashboard/super-admin',
  [ROLES.HOTEL_ADMIN]: '/dashboard/hotel-admin',
  [ROLES.STAFF]: '/dashboard/staff',
  [ROLES.GUEST]: '/dashboard/guest',
};

const extractDashboard = (responseBody, role) => {
  const dashboard = responseBody?.data?.dashboard;
  if (!dashboard || typeof dashboard !== 'object' || Array.isArray(dashboard)) {
    throw new Error('The server returned an invalid dashboard response.');
  }
  if (
    role === ROLES.SUPER_ADMIN &&
    (!Array.isArray(dashboard.hotelBreakdown) || !Array.isArray(dashboard.recentActivity))
  ) {
    throw new Error('The server returned an invalid Super Admin dashboard response.');
  }
  if (role === ROLES.GUEST && !Array.isArray(dashboard.upcomingReservations?.items)) {
    throw new Error('The server returned an invalid Guest dashboard response.');
  }
  return dashboard;
};

const dashboardService = {
  getOverview: async (params = {}, options = {}) => {
    const { data } = await api.get('/dashboard', { params, ...options });
    return extractDashboard(data);
  },
  getForRole: async (role, params = {}, options = {}) => {
    const endpoint = ROLE_DASHBOARD_PATH[role] || '/dashboard';
    const { data } = await api.get(endpoint, { params, ...options });
    return extractDashboard(data, role);
  },
};

export default dashboardService;
