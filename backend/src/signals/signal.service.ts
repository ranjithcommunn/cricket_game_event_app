import { SignalLogModel, Signal } from './signal.model';
import { AppSocketServer } from '../socket/types';

export const broadcastSignal = async (
  io: AppSocketServer,
  adminId: string,
  signal: Signal
): Promise<void> => {
  await SignalLogModel.create({ signal, adminId });

  io.emit('signal_received', {
    signal,
    timestamp: new Date().toISOString(),
  });
};
