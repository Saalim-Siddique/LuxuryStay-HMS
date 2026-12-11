import api from './api';

const settingsService = {
  getPublicBrand: async () => {
    const { data } = await api.get('/settings/public/brand');
    return data?.data?.brand || null;
  },
  getSystem: async () => {
    const { data } = await api.get('/settings/system');
    return data?.data?.settings || null;
  },
  updateSystem: async (payload) => {
    const { data } = await api.patch('/settings/system', payload);
    return data?.data?.settings || null;
  },
  getHotel: async (hotelId) => {
    const { data } = await api.get(hotelId ? `/settings/hotel/${hotelId}` : '/settings');
    return data?.data?.settings || null;
  },
  updateHotel: async (hotelId, payload) => {
    const { data } = await api.patch(
      hotelId ? `/settings/hotel/${hotelId}` : '/settings',
      payload
    );
    return data?.data?.settings || null;
  },
};

export default settingsService;
