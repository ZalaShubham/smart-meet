import api from './api';

export const analyticsService = {
  async detectAbsent(meetingId) {
    const { data } = await api.post(`/analytics/meetings/${meetingId}/detect-absent`);
    return data.data;
  },
  async listAbsent(params) {
    const { data } = await api.get('/analytics/absent', { params });
    return data.data.items;
  },
  async listPresent(params) {
    const { data } = await api.get('/analytics/present', { params });
    return data.data.items;
  },
  async listSummaries(params) {
    const { data } = await api.get('/analytics/summaries', { params });
    return data.data.items;
  },
  async recordFollowUp(memberId, payload) {
    const { data } = await api.post(`/analytics/repeat-absentees/${memberId}/follow-up`, payload);
    return data.data.summary;
  },
  async getDashboard(params) {
    const { data } = await api.get('/analytics/dashboard', { params });
    return data.data;
  },
  async getMyHistory() {
    const { data } = await api.get('/analytics/my-history');
    return data.data;
  },
};
