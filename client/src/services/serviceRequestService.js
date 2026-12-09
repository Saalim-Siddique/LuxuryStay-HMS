import api, { unwrapPaginated } from './api';

const serviceRequestService = {
  getAll: async (params = {}) => {
    const { data } = await api.get('/service-requests', { params });
    return unwrapPaginated(data, 'serviceRequests');
  },
  getMy: async (params = {}) => {
    const { data } = await api.get('/service-requests/my', { params });
    return unwrapPaginated(data, 'serviceRequests');
  },
  getOne: async (id) => {
    const { data } = await api.get(`/service-requests/${id}`);
    return data?.data?.serviceRequest || null;
  },
  create: async (payload) => {
    const { data } = await api.post('/service-requests', payload);
    return data?.data?.serviceRequest || null;
  },
  assign: async (id, payload) => {
    const { data } = await api.patch(`/service-requests/${id}/assign`, payload);
    return data?.data?.serviceRequest || null;
  },
  updateStatus: async (id, payload) => {
    const { data } = await api.patch(`/service-requests/${id}/status`, payload);
    return data?.data?.serviceRequest || null;
  },
  complete: async (id, payload = {}) => {
    const { data } = await api.patch(`/service-requests/${id}/complete`, payload);
    return data?.data?.serviceRequest || null;
  },
  cancel: async (id, reason) => {
    const { data } = await api.patch(`/service-requests/${id}/cancel`, reason ? { reason } : {});
    return data?.data?.serviceRequest || null;
  },
  postToInvoice: async (id, notes) => {
    const { data } = await api.post(`/service-requests/${id}/post-to-invoice`, notes ? { notes } : {});
    return data?.data || null;
  },
};

export default serviceRequestService;
