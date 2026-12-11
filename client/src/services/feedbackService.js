import api, { unwrapPaginated } from './api';

const feedbackService = {
  getPublicLatest: async (params = {}) => {
    const { data } = await api.get('/feedback/public', { params });
    return unwrapPaginated(data, 'feedback');
  },
  getPublic: async (hotelId, params = {}) => {
    const { data } = await api.get(`/feedback/public/${hotelId}`, { params });
    const unwrapped = unwrapPaginated(data, 'feedback');
    return {
      ...unwrapped,
      hotel: data?.data?.hotel || null,
      averageRating: data?.data?.averageRating ?? 0,
      totalReviews: data?.data?.totalReviews ?? 0,
    };
  },
  getMy: async (params = {}) => {
    const { data } = await api.get('/feedback/my', { params });
    return unwrapPaginated(data, 'feedback');
  },
  getAll: async (params = {}) => {
    const { data } = await api.get('/feedback', { params });
    return unwrapPaginated(data, 'feedback');
  },
  getSummary: async (params = {}) => {
    const { data } = await api.get('/feedback/summary', { params });
    return data?.data?.summary || null;
  },
  getOne: async (id) => {
    const { data } = await api.get(`/feedback/${id}`);
    return data?.data?.feedback || null;
  },
  submit: async (payload) => {
    const { data } = await api.post('/feedback', payload);
    return data?.data?.feedback || null;
  },
  respond: async (id, managementReply) => {
    const { data } = await api.patch(`/feedback/${id}/respond`, { managementReply });
    return data?.data?.feedback || null;
  },
  moderate: async (id, payload) => {
    const { data } = await api.patch(`/feedback/${id}/moderate`, payload);
    return data?.data?.feedback || null;
  },
  setFeatured: async (id, isFeatured) => {
    const { data } = await api.patch(`/feedback/${id}/moderate`, { isFeatured: Boolean(isFeatured) });
    return data?.data?.feedback || null;
  },
};

export default feedbackService;
