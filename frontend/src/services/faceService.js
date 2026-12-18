import api from './api';

export const faceService = {
  async getStatus() {
    const { data } = await api.get('/face/status');
    return data.data;
  },
  async enroll(samples, consentGiven) {
    const fd = new FormData();
    fd.append('consentGiven', String(Boolean(consentGiven)));
    samples.forEach((sample, idx) => {
      fd.append('samples', sample.blob, `face-sample-${idx + 1}.jpg`);
    });
    const { data } = await api.post('/face/enroll', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  async deleteProfile(reason = '') {
    const { data } = await api.delete('/face/profile', { data: { reason } });
    return data;
  },
  async createChallenge() {
    const { data } = await api.post('/face/challenge');
    return data.data;
  },
  async submitLiveness({ sessionId, nonce, frames, keyframeBlob }) {
    const fd = new FormData();
    fd.append('sessionId', sessionId);
    fd.append('nonce', nonce);
    fd.append('frames', JSON.stringify(frames));
    if (keyframeBlob) {
      fd.append('keyframe', keyframeBlob, 'liveness-keyframe.jpg');
    }
    const { data } = await api.post('/face/liveness', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data;
  },
  async verifyFace({ imageBlob, livenessSessionId = '', meetingId = '' }) {
    const fd = new FormData();
    fd.append('image', imageBlob, 'verify-face.jpg');
    if (livenessSessionId) fd.append('livenessSessionId', livenessSessionId);
    if (meetingId) fd.append('meetingId', meetingId);
    const { data } = await api.post('/face/verify', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data;
  },
  async getHistory(params) {
    const { data } = await api.get('/face/history', { params });
    return { ...data.data, meta: data.meta };
  },
  async reviewLog(id, payload) {
    const { data } = await api.patch(`/face/history/${id}/review`, payload);
    return data.data.log;
  },
};
