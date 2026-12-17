import api from './api';

export const meetingService = {
  async list(params) {
    const { data } = await api.get('/meetings', { params });
    return { items: data.data.items, meta: data.meta };
  },
  async getById(id) {
    const { data } = await api.get(`/meetings/${id}`);
    return data.data;
  },
  async getHistoryList(params) {
    const { data } = await api.get('/meetings/history', { params });
    return data.data.items;
  },
  async getHistoryDetails(id) {
    const { data } = await api.get(`/meetings/${id}/history-details`);
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post('/meetings', payload);
    return data.data.meeting;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/meetings/${id}`, payload);
    return data.data.meeting;
  },
  async complete(id) {
    const { data } = await api.post(`/meetings/${id}/complete`);
    return data.data;
  },
  async duplicate(id) {
    const { data } = await api.post(`/meetings/${id}/duplicate`);
    return data.data.meeting;
  },
  async remove(id) {
    const { data } = await api.delete(`/meetings/${id}`);
    return data;
  },
  async addInvitations(meetingId, payload) {
    const { data } = await api.post(`/meetings/${meetingId}/invitations`, payload);
    return data.data;
  },
  async sendInvitations(meetingId, payload) {
    const { data } = await api.post(`/meetings/${meetingId}/send-invitations`, payload);
    return data.data;
  },
  async updateInvitation(invitationId, payload) {
    const { data } = await api.patch(`/meetings/invitations/${invitationId}`, payload);
    return data.data.invitation;
  },
  async getMyInvitations() {
    const { data } = await api.get('/meetings/my/invitations');
    return data.data;
  },
};
