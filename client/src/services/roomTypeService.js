import api, { fetchAllPages, unwrapPaginated } from './api';

const roomTypeService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/room-types', { params });
    return unwrapPaginated(data, 'roomTypes');
  },
  getPublic: async (params = {}) => {
    const { data } = await api.get('/room-types/public', { params });
    return unwrapPaginated(data, 'roomTypes');
  },
  getAllPublic: (params = {}) => fetchAllPages(roomTypeService.getPublic, params),
  getOne: async (id) => {
    const { data } = await api.get(`/room-types/${id}`);
    return data?.data?.roomType || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/room-types', payload);
    return data?.data?.roomType || null;
  },
  update: async (id, payload) => {
    const { data } = await api.patch(`/room-types/${id}`, payload);
    return data?.data?.roomType || null;
  },
  uploadMedia: async (id, files) => {
    const formData = new FormData();
    (files || []).forEach((file) => formData.append('images', file));
    const { data } = await api.post(`/room-types/${id}/media`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data?.data?.roomType || null;
  },
  replaceMedia: async (id, publicId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    const { data } = await api.post(`/room-types/${id}/media/replace`, formData, {
      params: { publicId },
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data?.data?.roomType || null;
  },
  removeMedia: async (id, publicId) => {
    const { data } = await api.delete(`/room-types/${id}/media`, {
      params: { publicId },
    });
    return data?.data?.roomType || null;
  },
  activate: async (id) => {
    const { data } = await api.patch(`/room-types/${id}/activate`);
    return data?.data?.roomType || null;
  },
  deactivate: async (id) => {
    const { data } = await api.patch(`/room-types/${id}/deactivate`);
    return data?.data?.roomType || null;
  },
};

export default roomTypeService;
