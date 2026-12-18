import api from './api';

let inflightRefreshPromise = null;

export const authService = {
  async getBootstrapStatus() {
    const { data } = await api.get('/auth/bootstrap-status');
    return data.data;
  },
  async bootstrapSuperAdmin(payload) {
    const { data } = await api.post('/auth/bootstrap', payload);
    return data.data;
  },
  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    return data.data;
  },
  async registerOrganization(payload) {
    const { data } = await api.post('/auth/register-organization', payload);
    return data.data;
  },
  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data.data;
  },
  async refresh() {
    if (!inflightRefreshPromise) {
      inflightRefreshPromise = api
        .post('/auth/refresh')
        .then((res) => res.data.data)
        .finally(() => {
          inflightRefreshPromise = null;
        });
    }
    return inflightRefreshPromise;
  },
  async logout() {
    const { data } = await api.post('/auth/logout');
    return data;
  },
  async logoutAll() {
    const { data } = await api.post('/auth/logout-all');
    return data;
  },
  async getMe() {
    const { data } = await api.get('/auth/me');
    return data.data.user;
  },
  async updateMe(payload) {
    const { data } = await api.patch('/auth/me', payload);
    return data.data.user;
  },
  async selectOrganization(organizationId) {
    const { data } = await api.post('/auth/select-organization', { organizationId });
    return data.data;
  },
  async changePassword(payload) {
    const { data } = await api.patch('/auth/change-password', payload);
    return data.data;
  },
  async forgotPassword(payload) {
    const { data } = await api.post('/auth/forgot-password', payload);
    return data;
  },
  async resetPassword(payload) {
    const { data } = await api.post('/auth/reset-password', payload);
    return data;
  },
};
