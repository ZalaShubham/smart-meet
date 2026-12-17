import api from './api';

export const reportService = {
  async downloadReport({ type, format, meetingId = 'all', organizationId = 'all' }) {
    const response = await api.get('/reports/export', {
      params: { type, format, meetingId, organizationId },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `smartmeet-${type}.${format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const auditService = {
  async list(params) {
    const { data } = await api.get('/audit-logs', { params });
    return { items: data.data.items, meta: data.meta };
  },
};
