import api from './api';

const platformService = {
  getPlatforms: async () => {
    const res = await api.get('/sync/platforms');
    return res.data.data.profiles || [];
  },

  connect: async (platform, identifier) => {
    const res = await api.post(`/sync/platform/${platform}/connect`, {
      identifier: identifier.trim(),
    });
    return res.data.data;
  },

  refresh: async (platform) => {
    const res = await api.post(`/sync/platform/${platform}/refresh`);
    return res.data.data;
  },

  disconnect: async (platform) => {
    const res = await api.delete(`/sync/platform/${platform}`);
    return res.data.data;
  },
};

export default platformService;
