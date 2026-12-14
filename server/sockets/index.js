import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import SOSRequest from '../models/SOSRequest.js';
import { env } from '../config/env.js';
import { hashToken } from '../utils/crypto.js';
import { setSocketIO } from '../services/notificationService.js';

function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  }
  return cookies;
}

export function initSocketIO(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: [env.clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'].filter(Boolean),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const token = cookies[env.cookieName] || socket.handshake.auth?.token;

      if (token) {
        const decoded = jwt.verify(token, env.jwtSecret);
        const user = await User.findById(decoded.sub).select('-passwordHash');
        if (user && !user.isSuspended) {
          socket.user = user;
          return next();
        }
      }

      // Allow guest socket connection ONLY if tracking a specific SOS with a valid token
      const { requestId, trackingToken } = socket.handshake.auth || {};
      if (requestId && trackingToken) {
        const sos = await SOSRequest.findOne({ requestId: requestId.toUpperCase() }).select(
          '+trackingTokenHash'
        );
        if (sos && sos.trackingTokenHash && hashToken(trackingToken) === sos.trackingTokenHash) {
          socket.guestSosId = sos._id.toString();
          return next();
        }
      }

      return next(new Error('Socket authentication required'));
    } catch {
      return next(new Error('Invalid socket credentials'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.user) {
      socket.join(`user:${socket.user._id}`);
      socket.join(`role:${socket.user.role}`);
    } else if (socket.guestSosId) {
      socket.join(`sos:${socket.guestSosId}`);
      socket.join(`sos-recipient:${socket.guestSosId}`);
    }

    socket.on('sos:subscribe', async ({ sosId, trackingToken }) => {
      if (!sosId) return;
      const sos = await SOSRequest.findById(sosId).select('+trackingTokenHash');
      if (!sos) return;

      const isAdmin = socket.user?.role === 'admin';
      const isCitizen = socket.user && sos.citizen && String(sos.citizen) === String(socket.user._id);
      const isVolunteer =
        socket.user &&
        sos.assignedVolunteer &&
        String(sos.assignedVolunteer) === String(socket.user._id);
      const isValidGuest =
        trackingToken && sos.trackingTokenHash && hashToken(trackingToken) === sos.trackingTokenHash;

      if (isAdmin || isCitizen || isVolunteer || isValidGuest) {
        socket.join(`sos:${sos._id}`);
        if (isCitizen || isValidGuest) {
          socket.join(`sos-recipient:${sos._id}`);
        }
      }
    });
  });

  setSocketIO(io);
  return io;
}
