import { Server, Socket } from 'socket.io';
import { AccessTokenPayload } from '../auth/auth.types';

export interface SocketData {
  user: AccessTokenPayload;
}

export interface ServerToClientEvents {
  authenticated: (data: { status: 'success' | 'error'; message: string }) => void;
  signal_received: (data: { signal: 'up' | 'down'; timestamp: string }) => void;
  signal_ack: (data: { signal: 'up' | 'down' }) => void;
  signal_error: (data: { message: string }) => void;
  pong_probe: (clientSentAt: number) => void;
  force_logout: () => void;
}

export interface ClientToServerEvents {
  signal_up: () => void;
  signal_down: () => void;
  ping_probe: (clientSentAt: number) => void;
}

export type AppSocketServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
