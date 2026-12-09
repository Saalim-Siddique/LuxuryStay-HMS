import api, { unwrapPaginated } from './api';

const serviceCatalogService = {
  getPublic: async (params = {}) => {
    const { data } = await api.get('/services/public', { params });
    return unwrapPaginated(data, 'services');
  },
  getAll: async (params = {}) => {
    const { data } = await api.get('/services', { params });
    return unwrapPaginated(data, 'services');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/services/${id}`);
    return data?.data?.service || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/services', payload);
    return data?.data?.service || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/services/${id}`, payload);
    return data?.data?.service || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/services/${id}/activate`);
    return data?.data?.service || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/services/${id}/deactivate`);
    return data?.data?.service || null;
  },
};

export default serviceCatalogService;
