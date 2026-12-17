import api from './api';

export const notificationService = {
  async getConfigStatus() {
    const { data } = await api.get('/notifications/config-status');
    return data.data;
  },
  async list(params) {
    const { data } = await api.get('/notifications', { params });
    return { items: data.data.items, meta: data.meta };
  },
  async send(payload) {
    const { data } = await api.post('/notifications/send', payload);
    return data.data;
  },
  async sendAbsentNotifications(meetingId, payload) {
    const { data } = await api.post(`/notifications/meetings/${meetingId}/absent`, payload);
    return data.data;
  },
  async retry(id) {
    const { data } = await api.post(`/notifications/${id}/retry`);
    return data.data.notification;
  },
  async markManualSent(id) {
    const { data } = await api.post(`/notifications/${id}/mark-manual-sent`);
    return data.data.notification;
  },
};
