import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { verifyAccessToken } from '../auth/jwt';
import { broadcastSignal } from '../signals/signal.service';
import { AppSocket, AppSocketServer } from './types';
import { setIO } from './ioInstance';
import { markOnline, markOffline } from './onlineUsers';

export const createSocketServer = (httpServer: HttpServer): AppSocketServer => {
  const io: AppSocketServer = new SocketIOServer(httpServer, {
    cors: { origin: env.CORS_ORIGIN, methods: ['GET', 'POST'], credentials: true },
    transports: ['websocket', 'polling'],
    pingInterval: 15000,
    pingTimeout: 10000,
    // Signal payloads are ~50 bytes — per-message deflate adds CPU + framing
    // overhead with no size benefit at this scale. Disable it.
    perMessageDeflate: false,
    // Nobody fetches the built-in client bundle; all clients bundle socket.io-client.
    serveClient: false,
  });

  // Authenticate at handshake time — connection is refused before any
  // event handlers run if the JWT is missing/invalid (hardening over the
  // old post-connect "authenticate" event pattern, which trusted the
  // client-sent role until then).
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Authentication required'));
      return;
    }

    try {
      socket.data.user = verifyAccessToken(token);
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket: AppSocket) => {
    console.log(`🟢 Socket connected: ${socket.id} (user ${socket.data.user.sub}, role ${socket.data.user.role})`);
    markOnline(socket.data.user.sub, socket.id);

    const handleSignal = async (signal: 'up' | 'down') => {
      if (socket.data.user.role !== 'ADMIN') {
        socket.emit('signal_error', { message: 'Unauthorized' });
        return;
      }

      try {
        await broadcastSignal(io, socket.data.user.sub, signal);
        socket.emit('signal_ack', { signal });
      } catch (err) {
        console.error('❌ Failed to broadcast signal:', err);
        socket.emit('signal_error', { message: 'Failed to broadcast signal' });
      }
    };

    socket.on('signal_up', () => handleSignal('up'));
    socket.on('signal_down', () => handleSignal('down'));

    // Round-trip latency probe — client measures Date.now() - clientSentAt
    // to estimate connection quality, no actual bandwidth measurement needed.
    socket.on('ping_probe', (clientSentAt: number) => {
      socket.emit('pong_probe', clientSentAt);
    });

    socket.on('disconnect', () => {
      console.log('🔴 Socket disconnected:', socket.id);
      markOffline(socket.data.user.sub, socket.id);
    });
  });

  setIO(io);
  return io;
};
