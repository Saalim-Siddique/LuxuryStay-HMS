import api, { unwrapPaginated } from './api';

const userService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/users', { params });
    return unwrapPaginated(data, 'users');
  },
  getRoles: async () => {
    const { data } = await api.get('/users/roles');
    return data?.data || { roles: [], permissionGroups: [], grantablePermissions: [] };
  },
  getOne: async (id) => {
    const { data } = await api.get(`/users/${id}`);
    return data?.data?.user || null;
  },
  getProfile: async () => {
    const { data } = await api.get('/users/me');
    return data?.data?.user || null;
  },
  updateProfile: async (payload) => {
    const { data } = await api.patch('/users/me', payload);
    return data?.data?.user || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/users', payload);
    return data?.data?.user || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/users/${id}`, payload);
    return data?.data?.user || null;
  },
  assignRole: async (id, role, permissionGroups = undefined) => {
    const payload = { role };
    if (permissionGroups !== undefined) payload.permissionGroups = permissionGroups;
    const { data } = await api.patch(`/users/${id}/role`, payload);
    return data?.data?.user || null;
  },
  assignPermissions: async (id, { permissionGroups, customPermissions }) => {
    const { data } = await api.patch(`/users/${id}/permissions`, {
      permissionGroups,
      customPermissions,
    });
    return data?.data?.user || null;
  },
  assignHotels: async (id, hotelIds) => {
    const { data } = await api.patch(`/users/${id}/hotels`, { hotelIds });
    return data?.data?.user || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/users/${id}/activate`);
    return data?.data?.user || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/users/${id}/deactivate`);
    return data?.data?.user || null;
  },
};

export default userService;
