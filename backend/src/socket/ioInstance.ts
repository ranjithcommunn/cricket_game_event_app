import { AppSocketServer } from './types';

let ioInstance: AppSocketServer | null = null;

export const setIO = (io: AppSocketServer): void => {
  ioInstance = io;
};

export const getIO = (): AppSocketServer => {
  if (!ioInstance) {
    throw new Error('Socket.IO server has not been initialized yet');
  }
  return ioInstance;
};
