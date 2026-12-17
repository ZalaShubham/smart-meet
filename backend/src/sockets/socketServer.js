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
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.slice(7);
    if (!token) {
      return next(new Error('Unauthorized socket connection'));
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
    socket.on('meeting:join', (meetingId) => {
      if (meetingId && /^[a-fA-F0-9]{24}$/.test(String(meetingId))) {
        socket.join(`meeting:${meetingId}`);
      }
    });

    socket.on('meeting:leave', (meetingId) => {
      if (meetingId) {
        socket.leave(`meeting:${meetingId}`);
      }
    });
  });

  return ioInstance;
}

function emitMeetingAttendanceUpdate(meetingId, eventName, payload) {
  if (!ioInstance || !meetingId) return;
  ioInstance.to(`meeting:${meetingId}`).emit(eventName, payload);
}

module.exports = {
  initSocketServer,
  emitMeetingAttendanceUpdate,
};
