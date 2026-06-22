import { useCallback, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { SERVER_URL } from '../config/api';
import { getAccessToken } from '../utils/secureStorage';
import { useAppDispatch } from '../store/hooks';
import { setConnected, setLastSignal } from '../store/signalSlice';
import { Direction, SignalEvent } from '../types';

interface ServerToClientEvents {
  signal_received: (data: SignalEvent) => void;
  signal_ack: (data: { signal: Direction }) => void;
  signal_error: (data: { message: string }) => void;
}

interface ClientToServerEvents {
  signal_up: () => void;
  signal_down: () => void;
}

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const useSocket = (enabled: boolean) => {
  const dispatch = useAppDispatch();
  const socketRef = useRef<AppSocket | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;

    let isMounted = true;

    const connect = async () => {
      const token = await getAccessToken();
      if (!token || !isMounted) return;

      const socket: AppSocket = io(SERVER_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => dispatch(setConnected(true)));
      socket.on('disconnect', () => dispatch(setConnected(false)));
      socket.on('connect_error', () => dispatch(setConnected(false)));
      socket.on('signal_received', (data) => dispatch(setLastSignal(data)));
    };

    connect();

    return () => {
      isMounted = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
      dispatch(setConnected(false));
    };
  }, [enabled, dispatch]);

  const emitSignal = useCallback((direction: Direction) => {
    socketRef.current?.emit(direction === 'up' ? 'signal_up' : 'signal_down');
  }, []);

  return { emitSignal };
};
