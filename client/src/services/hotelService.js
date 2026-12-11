import api, { fetchAllPages, unwrapPaginated } from './api';

const hotelService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/hotels', { params });
    return unwrapPaginated(data, 'hotels');
  },
  getPublic: async (params = {}) => {
    const { data } = await api.get('/hotels/public', { params });
    return unwrapPaginated(data, 'hotels');
  },
  getAllPublic: (params = {}) => fetchAllPages(hotelService.getPublic, params),
  getPublicCities: async () => {
    const { data } = await api.get('/hotels/public/cities');
    return data?.data?.cities || [];
  },
  getOne: async (id) => {
    const { data } = await api.get(`/hotels/${id}`);
    return data?.data?.hotel || null;
  },
  getBySlug: async (slug) => {
    const { data } = await api.get(`/hotels/public/${slug}`);
    return data?.data?.hotel || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/hotels', payload);
    return data?.data?.hotel || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/hotels/${id}`, payload);
    return data?.data?.hotel || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/hotels/${id}/activate`);
    return data?.data?.hotel || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/hotels/${id}/deactivate`);
    return data?.data?.hotel || null;
  },
  setStatus: async (id, isActive) => {
    const { data } = await api.patch(`/hotels/${id}/status`, { isActive });
    return data?.data?.hotel || null;
  },
  uploadCover: async (id, file) => {
    const formData = new FormData();
    formData.append('image', file);
    const { data } = await api.post(`/hotels/${id}/cover-image`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data?.data?.hotel || null;
  },
  removeCover: async (id) => {
    const { data } = await api.delete(`/hotels/${id}/cover-image`);
    return data?.data?.hotel || null;
  },
  getSettings: async (id) => {
    const { data } = await api.get(`/hotels/${id}/settings`);
    return data?.data?.settings || null;
  },
  updateSettings: async (id, payload) => {
    const { data } = await api.patch(`/hotels/${id}/settings`, payload);
    return data?.data?.settings || null;
  },
};

export default hotelService;
