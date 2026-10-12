import { SignalLogModel, Signal } from './signal.model';
import { AppSocketServer } from '../socket/types';

export const broadcastSignal = async (
  io: AppSocketServer,
  adminId: string,
  signal: Signal
): Promise<void> => {
  // Broadcast first — every connected User's reaction time depends on this.
  // Logging the signal is for the Super Admin's activity feed only, so it
  // must never sit on the critical path; a slow DB write should not delay
  // delivery to Users by even one millisecond.
  io.emit('signal_received', {
    signal,
    timestamp: new Date().toISOString(),
  });

  SignalLogModel.create({ signal, adminId }).catch((err) => console.error('Failed to log signal:', err));
};
