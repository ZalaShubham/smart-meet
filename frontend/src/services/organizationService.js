import api from './api';

export const organizationService = {
  async listPublic() {
    const { data } = await api.get('/organizations/public');
    return data.data.items;
  },
  async list(params) {
    const { data } = await api.get('/organizations', { params });
    return { items: data.data.items, meta: data.meta };
  },
  async create(payload) {
    const { data } = await api.post('/organizations', payload);
    return data.data.organization;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/organizations/${id}`, payload);
    return data.data.organization;
  },
};
