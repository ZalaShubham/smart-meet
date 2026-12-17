import api from './api';

export const memberService = {
  async list(params) {
    const { data } = await api.get('/members', { params });
    return { items: data.data.items, meta: data.meta };
  },
  async create(payload) {
    const { data } = await api.post('/members', payload);
    return data.data.member;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/members/${id}`, payload);
    return data.data.member;
  },
  async bulkUpdateStatus(payload) {
    const { data } = await api.patch('/members/bulk-status', payload);
    return data.data;
  },
  async importFile(organizationId, file) {
    const formData = new FormData();
    formData.append('organizationId', organizationId);
    formData.append('file', file);
    const { data } = await api.post('/members/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data;
  },
  async downloadExport(params, format = 'xlsx') {
    const response = await api.get('/members/export', {
      params: { ...params, format },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `smartmeet-members.${format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  async downloadTemplate() {
    const response = await api.get('/members/import-template', {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'smartmeet-members-template.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  async listGuests(organizationId = 'all') {
    const { data } = await api.get('/members/guests', { params: { organizationId } });
    return data.data.items;
  },
  async createGuest(payload) {
    const { data } = await api.post('/members/guests', payload);
    return data.data.guest;
  },
};
