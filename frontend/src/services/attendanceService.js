import api from './api';

export const attendanceService = {
  async startOrRotateQR(meetingId, payload) {
    const { data } = await api.post(`/attendance/meeting/${meetingId}/qr/start`, payload);
    return data.data;
  },
  async stopAttendance(meetingId) {
    const { data } = await api.post(`/attendance/meeting/${meetingId}/qr/stop`);
    return data;
  },
  async verifyQR(token) {
    const { data } = await api.get('/attendance/qr/verify', { params: { token } });
    return data.data;
  },
  async submitCheckIn(formData) {
    const { data } = await api.post('/attendance/check-in', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data;
  },
  async getLiveAttendance(meetingId, params) {
    const { data } = await api.get(`/attendance/meeting/${meetingId}`, { params });
    return data.data;
  },
  async reviewAttendance(id, payload) {
    const { data } = await api.patch(`/attendance/${id}/review`, payload);
    return data.data.attendance;
  },
  async manualMark(payload) {
    const { data } = await api.post('/attendance/manual', payload);
    return data.data.attendance;
  },
};
