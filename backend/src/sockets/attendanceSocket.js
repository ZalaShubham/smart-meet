const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

let ioInstance = null;

function initSocketServer(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required for live socket'));
    }
    try {
      const decoded = jwt.verify(token, env.jwtAccessSecret);
      socket.user = decoded;
      return next();
    } catch {
      return next(new Error('Invalid socket token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:meeting', (meetingId) => {
      if (typeof meetingId === 'string' && /^[a-fA-F0-9]{24}$/.test(meetingId)) {
        socket.join(`meeting:${meetingId}`);
      }
    });

    socket.on('leave:meeting', (meetingId) => {
      if (typeof meetingId === 'string') {
        socket.leave(`meeting:${meetingId}`);
      }
    });
  });

  return ioInstance;
}

function emitMeetingAttendanceUpdate(meetingId, payload) {
  if (ioInstance && meetingId) {
    ioInstance.to(`meeting:${meetingId.toString()}`).emit('attendance:updated', payload);
  }
}

module.exports = {
  initSocketServer,
  emitMeetingAttendanceUpdate,
};
