import api from './api';

export const userService = {
  async getSummary() {
    const { data } = await api.get('/users/summary');
    return data.data;
  },
  async getRoleMatrix() {
    const { data } = await api.get('/users/roles-permissions');
    return data.data;
  },
  async listUsers(params) {
    const { data } = await api.get('/users', { params });
    return { items: data.data.items, meta: data.meta };
  },
  async createUser(payload) {
    const { data } = await api.post('/users', payload);
    return data.data.user;
  },
  async updateUserRole(id, payload) {
    const { data } = await api.patch(`/users/${id}/role`, payload);
    return data.data.user;
  },
  async updateUserStatus(id, payload) {
    const { data } = await api.patch(`/users/${id}/status`, payload);
    return data.data.user;
  },
};
