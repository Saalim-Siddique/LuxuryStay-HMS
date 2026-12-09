import api, { unwrapPaginated } from './api';

const cmsService = {
  // ── Public endpoints ───────────────────────────────────────────────────────
  getPublicSite: async (params = {}) => {
    const { data } = await api.get('/cms/public/site', { params });
    return data?.data || null;
  },
  getPublicHotel: async (slug, params = {}) => {
    const { data } = await api.get(`/cms/public/hotels/${slug}`, { params });
    return data?.data || null;
  },

  // ── Global config (Super Admin only) ───────────────────────────────────────
  getGlobalConfig: async () => {
    const { data } = await api.get('/cms/config/global');
    return data?.data?.config || null;
  },
  saveGlobalDraft: async (draftData) => {
    const { data } = await api.put('/cms/config/global/draft', { draftData });
    return data?.data?.config || null;
  },
  publishGlobal: async () => {
    const { data } = await api.post('/cms/config/global/publish');
    return data?.data?.config || null;
  },
  unpublishGlobal: async () => {
    const { data } = await api.post('/cms/config/global/unpublish');
    return data?.data?.config || null;
  },
  discardGlobalDraft: async () => {
    const { data } = await api.post('/cms/config/global/discard-draft');
    return data?.data?.config || null;
  },

  // ── Hotel config (Super Admin + assigned Hotel Admin) ──────────────────────
  getHotelConfig: async (hotelId) => {
    const { data } = await api.get(`/cms/config/hotel/${hotelId}`);
    return data?.data?.config || null;
  },
  saveHotelDraft: async (hotelId, draftData) => {
    const { data } = await api.put(`/cms/config/hotel/${hotelId}/draft`, { draftData });
    return data?.data?.config || null;
  },
  publishHotel: async (hotelId) => {
    const { data } = await api.post(`/cms/config/hotel/${hotelId}/publish`);
    return data?.data?.config || null;
  },
  unpublishHotel: async (hotelId) => {
    const { data } = await api.post(`/cms/config/hotel/${hotelId}/unpublish`);
    return data?.data?.config || null;
  },

  // ── Content items ──────────────────────────────────────────────────────────
  listItems: async (params = {}) => {
    const { data } = await api.get('/cms/items', { params });
    return unwrapPaginated(data, 'items');
  },
  createItem: async (payload) => {
    const { data } = await api.post('/cms/items', payload);
    return data?.data?.item || null;
  },
  updateItem: async (id, payload) => {
    const { data } = await api.patch(`/cms/items/${id}`, payload);
    return data?.data?.item || null;
  },
  publishItem: async (id) => {
    const { data } = await api.patch(`/cms/items/${id}/publish`);
    return data?.data?.item || null;
  },
  unpublishItem: async (id) => {
    const { data } = await api.patch(`/cms/items/${id}/unpublish`);
    return data?.data?.item || null;
  },
  reorderItems: async (payload) => {
    const { data } = await api.patch('/cms/items/reorder', payload);
    return data?.data?.items || [];
  },
  deleteItem: async (id) => {
    const { data } = await api.delete(`/cms/items/${id}`);
    return data?.data?.deleted || null;
  },

  // ── Media library ──────────────────────────────────────────────────────────
  listMedia: async (params = {}) => {
    const { data } = await api.get('/cms/media', { params });
    return unwrapPaginated(data, 'media');
  },
  uploadMedia: async (files, { scope = 'global', hotelId = null, folder = 'library', tags = '', alt = '', caption = '' } = {}) => {
    const formData = new FormData();
    Array.from(files || []).forEach((file) => {
      formData.append('images', file);
    });
    formData.append('scope', scope);
    if (hotelId) formData.append('hotelId', hotelId);
    if (folder) formData.append('folder', folder);
    if (tags) formData.append('tags', tags);
    if (alt) formData.append('alt', alt);
    if (caption) formData.append('caption', caption);

    const { data } = await api.post('/cms/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return data?.data?.media || [];
  },
  updateMedia: async (id, payload) => {
    const { data } = await api.patch(`/cms/media/${id}`, payload);
    return data?.data?.media || null;
  },
  replaceMedia: async (id, file, { alt, caption } = {}) => {
    const formData = new FormData();
    formData.append('image', file);
    if (alt !== undefined) formData.append('alt', alt);
    if (caption !== undefined) formData.append('caption', caption);

    const { data } = await api.post(`/cms/media/${id}/replace`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return data?.data?.media || null;
  },
  deleteMedia: async (id) => {
    const { data } = await api.delete(`/cms/media/${id}`);
    return data?.data?.deleted || null;
  },
};

export default cmsService;
